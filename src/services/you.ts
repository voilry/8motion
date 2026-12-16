/**
 * You screen read-model (T7.6, design 15.11). Every number comes from stat
 * events, titles and day rows — nothing is synthesized for display.
 */
import type { SqlDatabase } from '../data/db/driver';
import { StatsRepo, TitlesRepo } from '../data/repositories/world';
import { DaysRepo } from '../data/repositories/days';
import { addLocalDays } from '../engine/clock';
import { appDayFor } from './appSettings';

export interface StatView {
  id: string;
  name: string;
  description: string;
  value: number;
  /** Sum of event deltas over the last 7 days. */
  delta: number;
  /** Distinct evidence sources, e.g. ['workouts', 'steps']. */
  evidence: string[];
  /** 14 daily cumulative values, oldest first. */
  trend: number[];
}

const DAY_MS = 86_400_000;
const TREND_DAYS = 14;
const DELTA_DAYS = 7;

export function listStatViews(db: SqlDatabase, now: number = Date.now()): StatView[] {
  const repo = new StatsRepo(db);
  const since = now - TREND_DAYS * DAY_MS;
  return repo.list().map((stat) => {
    const events = repo.eventsSince(stat.id, since);
    const delta = events
      .filter((e) => e.at >= now - DELTA_DAYS * DAY_MS)
      .reduce((a, e) => a + e.delta, 0);
    const evidence = [...new Set(events.map((e) => e.source))];
    // Cumulative value at the end of each day, oldest first: start from the
    // value before the window and accumulate event deltas by day.
    const startValue = stat.value - events.reduce((a, e) => a + e.delta, 0);
    const trend: number[] = [];
    let running = startValue;
    for (let i = TREND_DAYS - 1; i >= 0; i -= 1) {
      const dayEnd = now - i * DAY_MS;
      running += events
        .filter((e) => e.at > dayEnd - DAY_MS && e.at <= dayEnd)
        .reduce((a, e) => a + e.delta, 0);
      trend.push(running);
    }
    return {
      id: stat.id,
      name: stat.name,
      description: stat.description,
      value: stat.value,
      delta,
      evidence,
      trend,
    };
  });
}

export interface TitleView {
  id: string;
  name: string;
  earnedAt: number;
}

export function listTitleViews(db: SqlDatabase): TitleView[] {
  return new TitlesRepo(db)
    .list()
    .map((t) => ({ id: t.id, name: t.name, earnedAt: t.earned_at }));
}

export interface HistoryDayView {
  date: string;
  completed: number;
  total: number;
}

/** Recent closed days with their tally; empty when there is nothing to show. */
export function listHistory(db: SqlDatabase, days = 7, now?: Date): HistoryDayView[] {
  const today = appDayFor(db, now ?? new Date());
  const from = addLocalDays(today, -days);
  return new DaysRepo(db)
    .range(from, today)
    .filter((d) => d.state === 'closed' || d.state === 'auto_closed')
    .map((d) => {
      let completed = 0;
      let total = 0;
      try {
        const tally = JSON.parse(d.tally_json ?? '{}') as { completed?: number; total?: number };
        completed = tally.completed ?? 0;
        total = tally.total ?? 0;
      } catch {
        // A missing tally just means no numbers to show for that day.
      }
      return { date: d.local_date, completed, total };
    })
    .reverse();
}
