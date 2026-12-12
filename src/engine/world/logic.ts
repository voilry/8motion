/**
 * World logic (agent.md 11.10, plan.md 7.5): stats, titles, codex, classes.
 *
 * Stats are AI-created but code-verified: a stat only moves when the
 * outcome matches the evidence rule attached to it — never because the AI
 * said so. Titles are granted when code verifies the proposed evidence
 * against history. Codex rules guarantee no pure-luck final slots.
 */

export interface StatEvidenceRule {
  /** Quest categories that feed this stat (e.g. 'movement', 'deep_work'). */
  categories?: string[];
  /** Need tags that feed this stat (e.g. 'health', 'competence'). */
  needTags?: string[];
  /** Health metrics that feed it (e.g. 'steps', 'sleep_minutes'). */
  healthMetrics?: string[];
}

export interface StatEvidenceOutcome {
  category?: string;
  needTag?: string;
  healthMetric?: string;
  isBoss?: boolean;
  difficulty?: number;
}

export function evidenceMatches(rule: StatEvidenceRule, o: StatEvidenceOutcome): boolean {
  if (o.category && rule.categories?.includes(o.category)) return true;
  if (o.needTag && rule.needTags?.includes(o.needTag)) return true;
  if (o.healthMetric && rule.healthMetrics?.includes(o.healthMetric)) return true;
  return false;
}

export interface StatDelta {
  statId: string;
  delta: number;
  source: string;
}

/** Boss floors and difficulty ≥ 4 count double — effort evidence, not votes. */
export function statDelta(rule: StatEvidenceRule, o: StatEvidenceOutcome): number {
  if (!evidenceMatches(rule, o)) return 0;
  let delta = 1;
  if (o.isBoss) delta += 1;
  if ((o.difficulty ?? 0) >= 4) delta += 1;
  return delta;
}

export function statDeltasForOutcome(
  stats: Array<{ id: string; rule: StatEvidenceRule }>,
  outcome: StatEvidenceOutcome,
): StatDelta[] {
  const out: StatDelta[] = [];
  for (const s of stats) {
    const delta = statDelta(s.rule, outcome);
    if (delta > 0) out.push({ statId: s.id, delta, source: outcome.category ?? outcome.healthMetric ?? 'outcome' });
  }
  return out;
}

// ── Titles ──────────────────────────────────────────────────────────────────

const STOPWORDS = new Set([
  'the', 'and', 'for', 'that', 'with', 'this', 'from', 'your', 'have', 'been', 'more', 'than',
]);

export interface TitleEvidenceCheck {
  ok: boolean;
  coverage: number;
  missing: string[];
}

/**
 * Verify a proposed title's evidence against the user's history corpus.
 * The corpus is the tagged plain-text digest of past days. Requires at
 * least 3 significant tokens in the evidence and ≥60% present in the corpus.
 */
export function verifyTitleEvidence(evidence: string, corpus: string[]): TitleEvidenceCheck {
  const tokens = [
    ...new Set(
      evidence
        .toLowerCase()
        .replace(/[^a-z0-9\s-]/g, ' ')
        .split(/\s+/)
        .filter((t) => t.length >= 4 && !STOPWORDS.has(t)),
    ),
  ];
  if (tokens.length < 3) {
    return { ok: false, coverage: 0, missing: tokens };
  }
  const hay = corpus.join(' ').toLowerCase();
  const missing = tokens.filter((t) => !hay.includes(t));
  const coverage = (tokens.length - missing.length) / tokens.length;
  return { ok: coverage >= 0.6, coverage, missing };
}

// ── Codex ───────────────────────────────────────────────────────────────────

export type CodexItemSource = 'gate' | 'streak' | 'boss' | 'milestone' | 'achievement';

export interface CodexItemProposal {
  name: string;
  rarity: 'common' | 'rare' | 'epic' | 'legendary';
  source: CodexItemSource;
}

export interface CodexSetProposal {
  name: string;
  size: number;
  items: CodexItemProposal[];
}

export interface CodexValidation {
  ok: boolean;
  issues: string[];
}

const DETERMINISTIC: CodexItemSource[] = ['streak', 'boss', 'milestone', 'achievement'];

export function validateCodexSetProposal(set: CodexSetProposal): CodexValidation {
  const issues: string[] = [];
  if (set.size < 6 || set.size > 12) issues.push(`Set size ${set.size} outside 6–12.`);
  if (set.items.length !== set.size) {
    issues.push(`Set declares size ${set.size} but lists ${set.items.length} items.`);
  }
  const names = new Set(set.items.map((i) => i.name.trim().toLowerCase()));
  if (names.size !== set.items.length) issues.push('Duplicate item names in set.');
  const deterministic = set.items.filter((i) => DETERMINISTIC.includes(i.source));
  if (deterministic.length === 0) {
    issues.push('A set needs at least one deterministic (non-Gate) source.');
  }
  const legendaries = set.items.filter((i) => i.rarity === 'legendary');
  for (const l of legendaries) {
    if (!DETERMINISTIC.includes(l.source)) {
      issues.push(`Legendary "${l.name}" must come from a deterministic source, not the Gate.`);
    }
  }
  if (deterministic.length < 2) {
    issues.push('At least two items must be earnable without Gate luck (final-slot guarantee).');
  }
  return { ok: issues.length === 0, issues };
}

/** True when every item in the set has been earned. */
export function isSetComplete(items: Array<{ earnedAt?: number | null }>): boolean {
  return items.length > 0 && items.every((i) => i.earnedAt != null);
}

// ── Class changes ───────────────────────────────────────────────────────────

export interface ClassChangeContext {
  level: number;
  statCount: number;
  /** Weeks since the last class change, null if never. */
  weeksSinceLastChange: number | null;
}

export const CLASS_CHANGE = {
  minLevel: 10,
  minStats: 3,
  minWeeksBetween: 4,
} as const;

export function canChangeClass(ctx: ClassChangeContext): { allowed: boolean; reasons: string[] } {
  const reasons: string[] = [];
  if (ctx.level < CLASS_CHANGE.minLevel) reasons.push(`Reach level ${CLASS_CHANGE.minLevel} first.`);
  if (ctx.statCount < CLASS_CHANGE.minStats) reasons.push(`Awake at least ${CLASS_CHANGE.minStats} stats first.`);
  if (ctx.weeksSinceLastChange != null && ctx.weeksSinceLastChange < CLASS_CHANGE.minWeeksBetween) {
    reasons.push(`Class can change once every ${CLASS_CHANGE.minWeeksBetween} weeks.`);
  }
  return { allowed: reasons.length === 0, reasons };
}

// ── Stats timing ─────────────────────────────────────────────────────────────

/** Whole weeks elapsed since the most recent stat creation; Infinity if none. */
export function weeksSinceLastStat(createdAts: number[], now: number): number {
  if (createdAts.length === 0) return Number.POSITIVE_INFINITY;
  const latest = Math.max(...createdAts);
  return Math.floor((now - latest) / (7 * 24 * 3600 * 1000));
}
