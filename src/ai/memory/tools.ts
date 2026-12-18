/**
 * Memory tools exposed to the AI (agent.md 8.3/8.4, T3.10).
 *
 *   read_file      read all or one section; records the read for write gating
 *   write_patch    create / replace_section / append_section / compact
 *   search_memory  semantic index when supplied, with lexical file fallback
 *   log_decision   append to ops/decisions.log (rolling 30)
 *
 * Hard rules enforced here, not in the prompt:
 * - core/ and MAP.md are never writable.
 * - Writes to world/ require world/stats.md to have been read this run
 *   (read-before-write for key decisions). Bootstrapping the very first
 *   world/stats.md is exempt.
 * - Existing non-scratch files must be read before they are patched.
 * - Every write re-checks the file's description header and token budget.
 */
import type { MemoryFs } from './fs';
import { safeRelPath } from './fs';
import {
  appendToSection,
  readMemory,
  replaceSection,
  writeFile,
  type WriteResult,
} from './sections';
import { appendDecision } from './decisions';

export class ReadBeforeWriteError extends Error {
  constructor(path: string, requirement: string) {
    super(`Read ${requirement} before patching ${path}.`);
    this.name = 'ReadBeforeWriteError';
  }
}

export interface MemoryToolContext {
  fs: MemoryFs;
  /** Paths read this run; shared by all tool calls in one run. */
  readLog: Set<string>;
  /** Optional run id, attached to decision-log entries. */
  runId?: string;
  /** Phase 9 semantic index; lexical file search remains the fallback. */
  semanticSearch?: (query: string, limit: number) => Promise<SearchHit[]>;
}

export function createMemoryToolContext(fs: MemoryFs, runId?: string): MemoryToolContext {
  return { fs, readLog: new Set(), runId };
}

export async function read_file(
  ctx: MemoryToolContext,
  path: string,
  heading?: string,
): Promise<{ path: string; heading: string | null; content: string }> {
  const result = await readMemory(ctx.fs, path, heading);
  ctx.readLog.add(result.path);
  return result;
}

export type WritePatchOp =
  | { kind: 'create_file'; content: string }
  | { kind: 'compact'; content: string }
  | { kind: 'replace_section'; heading: string; body: string }
  | { kind: 'append_section'; heading: string; body: string };

async function assertWriteAllowed(ctx: MemoryToolContext, safePath: string): Promise<void> {
  const exists = await ctx.fs.exists(safePath);
  const isNew = !exists;

  // World writes gate on having read the world bible's stat ledger first.
  if (safePath.startsWith('world/')) {
    const isBootstrap = safePath === 'world/stats.md' && isNew;
    if (!isBootstrap && !ctx.readLog.has('world/stats.md')) {
      throw new ReadBeforeWriteError(safePath, 'world/stats.md');
    }
  }

  // Existing non-scratch files must be read before they are patched.
  if (!isNew && !safePath.startsWith('scratch/') && !ctx.readLog.has(safePath)) {
    throw new ReadBeforeWriteError(safePath, safePath);
  }
}

export async function write_patch(
  ctx: MemoryToolContext,
  path: string,
  op: WritePatchOp,
): Promise<WriteResult> {
  const safe = safeRelPath(path); // may throw on traversal
  await assertWriteAllowed(ctx, safe);

  switch (op.kind) {
    case 'create_file':
      return writeFile(ctx.fs, safe, op.content);
    case 'compact':
      return writeFile(ctx.fs, safe, op.content, { compaction: true });
    case 'replace_section':
      return replaceSection(ctx.fs, safe, op.heading, op.body);
    case 'append_section':
      return appendToSection(ctx.fs, safe, op.heading, op.body);
  }
}

export interface SearchHit {
  path: string;
  score: number;
  excerpt: string;
}

/** Lexical search: term-frequency scoring with a phrase bonus. */
export async function search_memory(
  ctx: MemoryToolContext,
  query: string,
  limit = 5,
): Promise<SearchHit[]> {
  if (ctx.semanticSearch) {
    try {
      const hits = await ctx.semanticSearch(query, limit);
      if (hits.length > 0) return hits;
    } catch {
      // The source files remain available through lexical search below.
    }
  }
  const terms = query
    .toLowerCase()
    .split(/[^a-z0-9_']+/)
    .filter((t) => t.length >= 3);
  if (terms.length === 0) return [];
  const phrase = query.trim().toLowerCase();

  const files = await ctx.fs.listRecursive('');
  const hits: SearchHit[] = [];
  for (const path of files) {
    if (path === 'MAP.md') continue;
    let text: string;
    try {
      text = await ctx.fs.read(path);
    } catch {
      continue;
    }
    const lower = text.toLowerCase();
    let score = 0;
    for (const term of terms) {
      let idx = 0;
      let count = 0;
      while ((idx = lower.indexOf(term, idx)) !== -1) {
        count += 1;
        idx += term.length;
      }
      score += count;
    }
    if (phrase.length >= 4 && lower.includes(phrase)) score += 5;
    if (score <= 0) continue;
    const firstLine =
      text.split('\n').find((l) => terms.some((t) => l.toLowerCase().includes(t))) ?? '';
    hits.push({ path, score, excerpt: firstLine.slice(0, 200) });
  }
  return hits.sort((a, b) => b.score - a.score || a.path.localeCompare(b.path)).slice(0, limit);
}

export async function log_decision(
  ctx: MemoryToolContext,
  text: string,
): Promise<{ total: number; kept: number }> {
  const clean = text.trim();
  if (clean.length < 10) {
    throw new Error('Decision entries must be at least a short sentence (>= 10 chars).');
  }
  return appendDecision(ctx.fs, clean, ctx.runId);
}
