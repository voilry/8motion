/**
 * Logger: in-memory ring buffer with secret redaction.
 *
 * Nothing here ever writes to disk or the network. The ring holds the last
 * entries for the diagnostics screen / support bundle, and everything is
 * redacted *before* it enters the buffer — a leaked key never gets a chance
 * to persist anywhere.
 */

declare const __DEV__: boolean | undefined;
const IS_DEV = typeof __DEV__ !== 'undefined' && __DEV__ === true;

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface LogEntry {
  ts: number;
  level: LogLevel;
  tag: string;
  message: string;
  meta?: unknown;
}

const REDACTED = '[REDACTED]';
const RING_CAPACITY = 200;

// Note: plural "tokens" (e.g. tokens_in) stays visible on purpose — it is usage accounting, not a credential.
const SENSITIVE_KEY_RE =
  /(api[-_]?key|apikey|access[-_]?token|auth[-_]?token|refresh[-_]?token|secret|password|passwd|authorization|credentials?|token)$/i;

const VALUE_PATTERNS: RegExp[] = [
  /sk-[A-Za-z0-9_-]{8,}/g, // OpenAI-style keys
  /sk-ant-[A-Za-z0-9_-]{8,}/g, // Anthropic-style keys
  /Bearer\s+[A-Za-z0-9._\-]{8,}/gi,
  /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}/g, // JWTs
  /(key|token|secret|password|auth)(["'\s:=]+)[^\s"',}&]{8,}/gi,
];

function redactString(value: string): string {
  let out = value;
  for (const pattern of VALUE_PATTERNS) {
    out = out.replace(pattern, (match, ...groups) => {
      // For the generic "key: value" pattern keep the label, redact the value.
      if (typeof groups[0] === 'string' && typeof groups[1] === 'string') {
        return `${groups[0]}${groups[1]}${REDACTED}`;
      }
      return REDACTED;
    });
  }
  return out;
}

const MAX_DEPTH = 6;
const MAX_ARRAY = 50;

function redactValue(value: unknown, depth: number): unknown {
  if (value == null) return value;
  if (typeof value === 'string') return redactString(value);
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (value instanceof Error) {
    return { name: value.name, message: redactString(value.message) };
  }
  if (Array.isArray(value)) {
    if (depth >= MAX_DEPTH) return '[array]';
    return value.slice(0, MAX_ARRAY).map((v) => redactValue(v, depth + 1));
  }
  if (typeof value === 'object') {
    if (depth >= MAX_DEPTH) return '[object]';
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = SENSITIVE_KEY_RE.test(k) ? REDACTED : redactValue(v, depth + 1);
    }
    return out;
  }
  return String(value);
}

export interface Logger {
  debug(tag: string, message: string, meta?: unknown): void;
  info(tag: string, message: string, meta?: unknown): void;
  warn(tag: string, message: string, meta?: unknown): void;
  error(tag: string, message: string, meta?: unknown): void;
  recent(): LogEntry[];
  clear(): void;
  /** Plain-text dump for the diagnostics bundle. Already redacted. */
  exportText(): string;
}

export function createLogger(capacity: number = RING_CAPACITY): Logger {
  const ring: LogEntry[] = [];

  const write = (level: LogLevel, tag: string, message: string, meta?: unknown) => {
    const entry: LogEntry = {
      ts: Date.now(),
      level,
      tag,
      message: redactString(message),
      ...(meta !== undefined ? { meta: redactValue(meta, 0) } : {}),
    };
    ring.push(entry);
    if (ring.length > capacity) ring.shift();
    if (IS_DEV) {
      const line = `[${entry.tag}] ${entry.message}`;
      if (level === 'error') console.error(line);
      else if (level === 'warn') console.warn(line);
      else console.log(line);
    }
  };

  return {
    debug: (tag, message, meta) => write('debug', tag, message, meta),
    info: (tag, message, meta) => write('info', tag, message, meta),
    warn: (tag, message, meta) => write('warn', tag, message, meta),
    error: (tag, message, meta) => write('error', tag, message, meta),
    recent: () => [...ring],
    clear: () => {
      ring.length = 0;
    },
    exportText: () =>
      ring
        .map((e) => {
          const meta = e.meta === undefined ? '' : ` ${safeJson(e.meta)}`;
          return `${new Date(e.ts).toISOString()} ${e.level.toUpperCase()} [${e.tag}] ${e.message}${meta}`;
        })
        .join('\n'),
  };
}

function safeJson(value: unknown): string {
  try {
    return JSON.stringify(value);
  } catch {
    return '[unserializable]';
  }
}

/** Shared app logger. */
export const logger = createLogger();
