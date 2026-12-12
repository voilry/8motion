/**
 * Section-aware read/write for memory files.
 *
 * Rules enforced here (agent.md 8.3):
 * - Paths stay inside the writable roots (user/, world/, quests/, ops/, scratch/).
 *   core/ and MAP.md are rejected.
 * - The first line of every file is a description header; writes that would
 *   strip or never add it are rejected.
 * - Writes are surgical: replace_section / append_section (plus create and
 *   compact, which replace the whole file but still enforce header + budget).
 * - Every write re-checks the file's token budget.
 */
import type { MemoryFs } from './fs';
import { safeRelPath } from './fs';
import { budgetFor, estimateTokens, BudgetExceededError } from './budgets';
import { parseDescription, regenerateMap } from './map';

export const WRITABLE_ROOTS = ['user/', 'world/', 'quests/', 'ops/', 'scratch/'] as const;
const READONLY_PREFIXES = ['core/'];

export class ReadOnlyPathError extends Error {
  constructor(path: string) {
    super(`Path is read-only: ${path}`);
    this.name = 'ReadOnlyPathError';
  }
}

export class SectionNotFoundError extends Error {
  constructor(path: string, heading: string) {
    super(`Section "${heading}" not found in ${path}. Use append_section to create it.`);
    this.name = 'SectionNotFoundError';
  }
}

export class MissingHeaderError extends Error {
  constructor(path: string) {
    super(`${path} must start with a description header (<!-- description: ... -->).`);
    this.name = 'MissingHeaderError';
  }
}

const HEADING_RE = /^(#{1,6})\s+(.+?)\s*$/;

interface SectionSpan {
  headingLine: number;
  level: number;
  headingText: string;
  startLine: number; // body start (after heading)
  endLine: number; // exclusive: next same-or-higher-level heading or EOF
}

function parseSections(lines: string[]): SectionSpan[] {
  const heads: Array<{ line: number; level: number; text: string }> = [];
  for (let i = 0; i < lines.length; i++) {
    const m = HEADING_RE.exec(lines[i]!);
    if (m) heads.push({ line: i, level: m[1]!.length, text: m[2]! });
  }
  return heads.map((h, idx) => {
    let end = lines.length;
    for (let j = idx + 1; j < heads.length; j++) {
      if (heads[j]!.level <= h.level) {
        end = heads[j]!.line;
        break;
      }
    }
    return { headingLine: h.line, level: h.level, headingText: h.text, startLine: h.line + 1, endLine: end };
  });
}

function findSection(lines: string[], heading: string): SectionSpan | undefined {
  const wanted = heading.trim().toLowerCase();
  return parseSections(lines).find((s) => s.headingText.trim().toLowerCase() === wanted);
}

export interface SectionRead {
  path: string;
  heading: string | null;
  content: string;
}

/** Whole file, or one section when `heading` is given. */
export async function readMemory(fs: MemoryFs, path: string, heading?: string): Promise<SectionRead> {
  const safe = checkedReadable(path);
  const text = await fs.read(safe);
  if (!heading) return { path: safe, heading: null, content: text };
  const lines = text.split('\n');
  const span = findSection(lines, heading);
  if (!span) throw new SectionNotFoundError(safe, heading);
  return {
    path: safe,
    heading,
    content: lines.slice(span.headingLine, span.endLine).join('\n'),
  };
}

function checkedReadable(path: string): string {
  return safeRelPath(path); // may read anything, including core/ and MAP.md
}

function checkedWritable(path: string): string {
  const safe = safeRelPath(path);
  if (READONLY_PREFIXES.some((p) => safe === p.slice(0, -1) || safe.startsWith(p))) {
    throw new ReadOnlyPathError(safe);
  }
  if (safe === 'MAP.md') throw new ReadOnlyPathError(safe);
  if (!WRITABLE_ROOTS.some((root) => safe.startsWith(root))) {
    throw new ReadOnlyPathError(safe);
  }
  return safe;
}

async function finalizeWrite(
  fs: MemoryFs,
  path: string,
  content: string,
): Promise<{ mapUpdated: boolean }> {
  if (!parseDescription(content)) throw new MissingHeaderError(path);
  const budget = budgetFor(path);
  if (budget !== null) {
    const used = estimateTokens(content);
    if (used > budget) throw new BudgetExceededError(path, budget, used);
  }
  await fs.write(path, content);
  let mapUpdated = true;
  try {
    await regenerateMap(fs);
  } catch {
    mapUpdated = false; // the write stands; MAP will be rebuilt on next boot/write
  }
  return { mapUpdated };
}

export interface WriteResult {
  path: string;
  mapUpdated: boolean;
}

/** Create a new file (or overwrite with explicit compaction). Prefer patch ops. */
export async function writeFile(
  fs: MemoryFs,
  path: string,
  content: string,
  opts: { compaction?: boolean } = {},
): Promise<WriteResult> {
  const safe = checkedWritable(path);
  const exists = await fs.exists(safe);
  if (exists && !opts.compaction) {
    throw new Error(`${safe} exists; use patch ops, or pass { compaction: true } for whole-file compaction.`);
  }
  const { mapUpdated } = await finalizeWrite(fs, safe, content);
  return { path: safe, mapUpdated };
}

/** Replace the body of a section (heading line kept). Section must exist. */
export async function replaceSection(
  fs: MemoryFs,
  path: string,
  heading: string,
  body: string,
): Promise<WriteResult> {
  const safe = checkedWritable(path);
  const text = await fs.read(safe);
  const lines = text.split('\n');
  const span = findSection(lines, heading);
  if (!span) throw new SectionNotFoundError(safe, heading);
  const before = lines.slice(0, span.startLine);
  const after = lines.slice(span.endLine);
  const bodyLines = body.replace(/\n+$/, '').split('\n');
  const out = [...before, ...bodyLines, ...(after.length && after[0] !== '' ? [''] : []), ...after].join('\n');
  const { mapUpdated } = await finalizeWrite(fs, safe, out);
  return { path: safe, mapUpdated };
}

/** Append lines at the end of a section; creates the section if missing. */
export async function appendToSection(
  fs: MemoryFs,
  path: string,
  heading: string,
  body: string,
): Promise<WriteResult> {
  const safe = checkedWritable(path);
  const exists = await fs.exists(safe);
  if (!exists) {
    throw new Error(`${safe} does not exist; create it with writeFile first (header required).`);
  }
  const text = await fs.read(safe);
  const lines = text.split('\n');
  const span = findSection(lines, heading);
  const bodyLines = body.replace(/\n+$/, '').split('\n');
  let out: string;
  if (span) {
    const before = lines.slice(0, span.endLine);
    // ensure separation from previous content
    if (before.length && before[before.length - 1]!.trim() !== '') before.push('');
    const after = lines.slice(span.endLine);
    out = [...before, ...bodyLines, ...(after.length ? [''] : []), ...after].join('\n');
  } else {
    const level = '##';
    const sep = text.endsWith('\n') ? '' : '\n';
    out = `${text}${sep}\n${level} ${heading}\n${bodyLines.join('\n')}\n`;
  }
  const { mapUpdated } = await finalizeWrite(fs, safe, out);
  return { path: safe, mapUpdated };
}
