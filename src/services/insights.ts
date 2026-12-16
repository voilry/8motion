/**
 * Insight evidence gate (T7.8, plan.md 9.1/9.6).
 *
 * Plans carry candidate insights; code decides whether the evidence holds
 * against real stored data before one can be shown. Candidates without
 * evidence (plain strings) never surface — an insight never appears without
 * supporting data.
 */
import type { SqlDatabase } from '../data/db/driver';
import { ProgressRepo } from '../data/repositories/progress';
import { addLocalDays, compareLocalDate, localTimeOf } from '../engine/clock';
import type { InsightCandidate, InsightEvidence } from '../engine/types';

const LOOKBACK_DAYS = 14;

function windowQuests(
  db: SqlDatabase,
  date: string,
): { state: string; category: string | null; ended_at: number | null; local_date: string }[] {
  const from = addLocalDays(date, -LOOKBACK_DAYS);
  return db
    .all<{ state: string; category: string | null; ended_at: number | null; local_date: string }>(
      'SELECT state, category, ended_at, local_date FROM quests',
    )
    .filter((q) => compareLocalDate(q.local_date, from) >= 0 && compareLocalDate(q.local_date, date) <= 0);
}

export function evidenceHolds(
  db: SqlDatabase,
  evidence: InsightEvidence,
  date: string,
): boolean {
  switch (evidence.kind) {
    case 'completions_before': {
      const quests = windowQuests(db, date);
      const before = quests.filter(
        (q) =>
          q.state === 'completed' &&
          q.ended_at != null &&
          localTimeOf(new Date(q.ended_at)) <= evidence.time,
      );
      return before.length >= evidence.minCount;
    }
    case 'category_completion': {
      const terminal = new Set(['completed', 'partial', 'declined', 'expired']);
      const samples = windowQuests(db, date).filter(
        (q) => q.category === evidence.category && terminal.has(q.state),
      );
      if (samples.length < evidence.minSamples) return false;
      const done = samples.filter((q) => q.state === 'completed').length;
      return done / samples.length >= evidence.minRate;
    }
    case 'streak_gte':
      return new ProgressRepo(db).get().streak >= evidence.days;
    case 'total_completions_gte': {
      const row = db.first<{ n: number }>(
        `SELECT COUNT(*) AS n FROM quests WHERE state = 'completed'`,
      );
      return (row?.n ?? 0) >= evidence.count;
    }
  }
}

/** Return the texts of candidates whose evidence holds, in plan order. */
export function supportedInsights(
  db: SqlDatabase,
  candidates: InsightCandidate[] | undefined,
  date: string,
): string[] {
  if (!candidates || candidates.length === 0) return [];
  const out: string[] = [];
  for (const candidate of candidates) {
    if (typeof candidate === 'string') continue;
    if (evidenceHolds(db, candidate.evidence, date)) out.push(candidate.text);
  }
  return out;
}
