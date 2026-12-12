/**
 * Per-file size budgets for memory files, approximated as chars / 4.
 * Exceeding a budget rejects the write with instructions to compact first —
 * the AI never gets to silently bloat the frozen prefix or its working set.
 */

export const CHARS_PER_TOKEN = 4;

/** Budgets in estimated tokens, keyed by exact memory-root-relative path. */
export const FILE_BUDGETS: Record<string, number> = {
  'user/profile.md': 2500,
  'user/patterns.md': 2000,
  'user/goals.md': 800,
  'world/stats.md': 1200,
  'world/classes_titles.md': 800,
  'world/codex.md': 1500,
  'world/lore.md': 800,
  'quests/history_summary.md': 2000,
  'scratch/notes_to_self.md': 400,
};

/** Fallback for files without an explicit budget. */
export const DEFAULT_BUDGET_TOKENS = 1200;

/** Raw archives and the rolling decision log are exempt (see T3.11). */
const UNBUDGETED_PREFIXES = ['quests/archive/'];
const UNBUDGETED_PATHS = new Set(['ops/decisions.log']);

export function budgetFor(path: string): number | null {
  if (UNBUDGETED_PATHS.has(path)) return null;
  if (UNBUDGETED_PREFIXES.some((p) => path.startsWith(p))) return null;
  return FILE_BUDGETS[path] ?? DEFAULT_BUDGET_TOKENS;
}

export function estimateTokens(text: string): number {
  return Math.ceil(text.length / CHARS_PER_TOKEN);
}

export class BudgetExceededError extends Error {
  constructor(
    public readonly path: string,
    public readonly budgetTokens: number,
    public readonly actualTokens: number,
  ) {
    super(
      `"${path}" would be ~${actualTokens} tokens (budget ${budgetTokens}). ` +
        `Compact the file first (merge, dedupe, drop stale lines), then retry the write.`,
    );
    this.name = 'BudgetExceededError';
  }
}
