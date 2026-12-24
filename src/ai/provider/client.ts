/**
 * Minimal OpenAI-compatible chat-completions client.
 *
 * Deliberately small: one endpoint, no streaming, injected fetch for tests.
 * Safety properties:
 * - The API key travels only in the Authorization header of the request.
 *   It is never logged — `redact` scrubs it from anything error-shaped.
 * - Retries with backoff apply only to retryable failures (429/5xx/network/
 *   timeout). 4xx (other than 429) fails immediately and loudly.
 * - Response bodies are bounded before parsing.
 */
import type {
  ChatRequest,
  ChatResult,
  ChatUsage,
  FinishReason,
  ProviderConfig,
  ToolCall,
} from './types';
import { ProviderError } from './types';

export type FetchLike = (
  url: string,
  init: {
    method: string;
    headers: Record<string, string>;
    body: string;
    signal?: AbortSignal;
  },
) => Promise<{ status: number; text(): Promise<string> }>;

export interface ProviderDeps {
  fetchFn?: FetchLike;
  sleep?: (ms: number) => Promise<void>;
  /** Injected randomness for jitter; defaults to Math.random. */
  random?: () => number;
}

const DEFAULT_TIMEOUT_MS = 120_000;
const DEFAULT_MAX_RETRIES = 2;
const MAX_BODY_BYTES = 4 * 1024 * 1024;

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function normalizeBaseUrl(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  // Accept both "https://host/v1" and a bare "https://host".
  return /\/v\d+$/.test(trimmed) ? trimmed : `${trimmed}/v1`;
}

function usageOf(raw: unknown): ChatUsage {
  const u = (raw ?? {}) as Record<string, unknown>;
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  return {
    promptTokens: num(u.prompt_tokens),
    completionTokens: num(u.completion_tokens),
    totalTokens: num(u.total_tokens) || num(u.prompt_tokens) + num(u.completion_tokens),
  };
}

async function parseErrorBody(text: string): Promise<string> {
  try {
    const parsed = JSON.parse(text) as { error?: { message?: string } | string };
    if (typeof parsed.error === 'string') return parsed.error;
    if (parsed.error && typeof parsed.error.message === 'string') return parsed.error.message;
    return text.slice(0, 200);
  } catch {
    return text.slice(0, 200);
  }
}

function redact(s: string, secrets: string[]): string {
  let out = s;
  for (const secret of secrets) {
    if (secret) out = out.split(secret).join('[REDACTED]');
  }
  return out;
}

export class ChatProvider {
  private readonly fetchFn: FetchLike;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly random: () => number;

  constructor(
    private readonly config: ProviderConfig,
    deps: ProviderDeps = {},
  ) {
    this.fetchFn = deps.fetchFn ?? ((globalThis.fetch as unknown as FetchLike) ?? missingFetch);
    this.sleep = deps.sleep ?? defaultSleep;
    this.random = deps.random ?? Math.random;
    if (!config.apiKey || config.apiKey.trim().length === 0) {
      throw new ProviderError('auth', 'API key is empty');
    }
    if (!config.baseUrl || !/^https?:\/\//.test(config.baseUrl.trim())) {
      throw new ProviderError('bad_request', 'Base URL must start with http:// or https://');
    }
  }

  private get endpoint(): string {
    return `${normalizeBaseUrl(this.config.baseUrl)}/chat/completions`;
  }

  async chat(request: ChatRequest): Promise<ChatResult> {
    const maxRetries = this.config.maxRetries ?? DEFAULT_MAX_RETRIES;
    let attempt = 0;
    let lastError: ProviderError | null = null;

    while (attempt <= maxRetries) {
      try {
        return await this.attemptOnce(request);
      } catch (err) {
        const providerErr =
          err instanceof ProviderError
            ? err
            : new ProviderError('network', messageOf(err), undefined, true);
        lastError = providerErr;
        if (!providerErr.retryable || attempt === maxRetries) throw providerErr;
        // Full-jitter backoff: 400ms * 2^n, plus up to 400ms jitter.
        const backoff = 400 * 2 ** attempt + this.random() * 400;
        await this.sleep(backoff);
        attempt += 1;
      }
    }
    throw lastError ?? new ProviderError('network', 'Unknown failure', undefined, false);
  }

  private async attemptOnce(request: ChatRequest): Promise<ChatResult> {
    const { baseUrl, apiKey, model } = this.config;
    void baseUrl;
    const timeoutMs = this.config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    const body: Record<string, unknown> = {
      model,
      messages: request.messages,
      temperature: request.temperature ?? 0.7,
      max_tokens: request.maxTokens ?? 4096,
    };
    if (request.tools?.length) body.tools = request.tools;
    if (request.responseFormat && (this.config.supportsJsonSchema ?? true)) {
      body.response_format = {
        type: 'json_schema',
        json_schema: { name: request.responseFormat.name, schema: request.responseFormat.schema, strict: true },
      };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response: { status: number; text(): Promise<string> };
    try {
      response = await this.fetchFn(this.endpoint, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${apiKey}`,
          ...this.config.defaultHeaders,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
    } catch (err) {
      if (controller.signal.aborted) {
        throw new ProviderError('timeout', `Provider did not respond within ${timeoutMs}ms`, undefined, true);
      }
      throw new ProviderError('network', redact(messageOf(err), [apiKey]), undefined, true);
    } finally {
      clearTimeout(timer);
    }

    const rawText = await response.text();
    if (rawText.length > MAX_BODY_BYTES) {
      throw new ProviderError('invalid_response', 'Provider response exceeded 4 MB', response.status, false);
    }

    if (response.status < 200 || response.status >= 300) {
      const detail = redact(await parseErrorBody(rawText), [apiKey]);
      throw statusToError(response.status, detail);
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      throw new ProviderError('invalid_response', 'Response was not valid JSON', response.status, false);
    }

    const choice = (parsed as { choices?: Array<Record<string, unknown>> })?.choices?.[0];
    if (!choice) {
      throw new ProviderError('invalid_response', 'Response contained no choices', response.status, false);
    }
    const message = (choice.message ?? {}) as Record<string, unknown>;
    const toolCalls = normalizeToolCalls(message.tool_calls);
    const content = typeof message.content === 'string' ? message.content : null;
    if (content === null && toolCalls.length === 0) {
      throw new ProviderError('invalid_response', 'Response had neither content nor tool calls', response.status, false);
    }

    return {
      content,
      toolCalls,
      finishReason: (choice.finish_reason as FinishReason | undefined) ?? null,
      usage: usageOf((parsed as { usage?: unknown }).usage),
      model: typeof (parsed as { model?: unknown }).model === 'string' ? (parsed as { model: string }).model : model,
    };
  }
}

function normalizeToolCalls(raw: unknown): ToolCall[] {
  if (!Array.isArray(raw)) return [];
  const out: ToolCall[] = [];
  for (const item of raw) {
    const fn = (item as ToolCall)?.function;
    if (!fn || typeof fn.name !== 'string') continue;
    out.push({
      id: typeof (item as ToolCall).id === 'string' ? (item as ToolCall).id : `call_${out.length}`,
      type: 'function',
      function: { name: fn.name, arguments: typeof fn.arguments === 'string' ? fn.arguments : '{}' },
    });
  }
  return out;
}

function statusToError(status: number, detail: string): ProviderError {
  if (status === 401 || status === 403) return new ProviderError('auth', `Auth failed (${status}): ${detail}`, status);
  if (status === 404) return new ProviderError('not_found', `Not found (404): ${detail}`, status);
  if (status === 429) return new ProviderError('rate_limited', `Rate limited: ${detail}`, status, true);
  if (status >= 500) return new ProviderError('server', `Provider error (${status}): ${detail}`, status, true);
  return new ProviderError('bad_request', `Request rejected (${status}): ${detail}`, status);
}

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function missingFetch(): never {
  throw new ProviderError('network', 'No fetch implementation available on this platform', undefined, false);
}

/** Cheap connectivity + key sanity check for the settings screen. */
export type ProviderTestErrorCode =
  | 'bad_request'
  | 'auth'
  | 'not_found'
  | 'rate_limited'
  | 'server'
  | 'network'
  | 'timeout'
  | 'invalid_response';

export async function testConnection(
  config: ProviderConfig,
  deps: ProviderDeps = {},
): Promise<{
  ok: boolean;
  latencyMs?: number;
  error?: string;
  errorCode?: ProviderTestErrorCode;
  model?: string;
}> {
  const started = Date.now();
  try {
    const provider = new ChatProvider({ ...config, timeoutMs: Math.min(config.timeoutMs ?? 30_000, 30_000) }, deps);
    const result = await provider.chat({
      messages: [{ role: 'user', content: 'ping' }],
      maxTokens: 1,
      temperature: 0,
    });
    return { ok: true, latencyMs: Date.now() - started, model: result.model };
  } catch (err) {
    const message = err instanceof ProviderError ? err.message : messageOf(err);
    return {
      ok: false,
      latencyMs: Date.now() - started,
      error: redact(message, [config.apiKey]),
      errorCode: err instanceof ProviderError ? err.kind : 'network',
    };
  }
}
