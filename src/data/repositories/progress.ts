/**
 * Progress repository — the single-row table describing where the user is.
 * The row always exists (seeded by migration 001).
 */
import type { SqlDatabase } from '../db/driver';
import type { Mode, Persona, WorldPhase } from '../../engine/types';

export interface ProgressRow {
  level: number;
  xpIntoLevel: number;
  totalBankedXp: number;
  rank: string;
  streak: number;
  bestStreak: number;
  lastOpenedDate: string | null;
  shields: number;
  worldPhase: WorldPhase;
  weeksSinceStat: number;
  mode: Mode;
  persona: Persona;
  modeLockedUntil: number | null;
  planLengthDays: number;
  weeklyPenaltyRatio: number;
  weeklyPenaltyWeek: string | null;
  rankDroppedWeek: string | null;
  keyQuestsSinceKey: number;
}

const COLS: Record<keyof ProgressRow, string> = {
  level: 'level',
  xpIntoLevel: 'xp_into_level',
  totalBankedXp: 'total_banked_xp',
  rank: 'rank',
  streak: 'streak',
  bestStreak: 'best_streak',
  lastOpenedDate: 'last_opened_date',
  shields: 'shields',
  worldPhase: 'world_phase',
  weeksSinceStat: 'weeks_since_stat',
  mode: 'mode',
  persona: 'persona',
  modeLockedUntil: 'mode_locked_until',
  planLengthDays: 'plan_length_days',
  weeklyPenaltyRatio: 'weekly_penalty_ratio',
  weeklyPenaltyWeek: 'weekly_penalty_week',
  rankDroppedWeek: 'rank_dropped_week',
  keyQuestsSinceKey: 'key_quests_since_key',
};

const EDITABLE = new Set(Object.keys(COLS) as Array<keyof ProgressRow>);

function fromRow(r: Record<string, unknown>): ProgressRow {
  return {
    level: Number(r.level),
    xpIntoLevel: Number(r.xp_into_level),
    totalBankedXp: Number(r.total_banked_xp),
    rank: String(r.rank),
    streak: Number(r.streak),
    bestStreak: Number(r.best_streak),
    lastOpenedDate: (r.last_opened_date as string | null) ?? null,
    shields: Number(r.shields),
    worldPhase: r.world_phase as WorldPhase,
    weeksSinceStat: Number(r.weeks_since_stat),
    mode: r.mode as Mode,
    persona: r.persona as Persona,
    modeLockedUntil: (r.mode_locked_until as number | null) ?? null,
    planLengthDays: Number(r.plan_length_days),
    weeklyPenaltyRatio: Number(r.weekly_penalty_ratio),
    weeklyPenaltyWeek: (r.weekly_penalty_week as string | null) ?? null,
    rankDroppedWeek: (r.rank_dropped_week as string | null) ?? null,
    keyQuestsSinceKey: Number(r.key_quests_since_key),
  };
}

export class ProgressRepo {
  constructor(private readonly db: SqlDatabase) {}

  get(): ProgressRow {
    const row = this.db.first('SELECT * FROM progress WHERE id = 1');
    if (!row) throw new Error('progress row missing — migration 001 must seed it');
    return fromRow(row);
  }

  patch(patch: Partial<ProgressRow>): ProgressRow {
    const sets: string[] = [];
    const values: (string | number | null)[] = [];
    for (const [key, value] of Object.entries(patch) as Array<[keyof ProgressRow, unknown]>) {
      if (!EDITABLE.has(key)) throw new Error(`Cannot patch progress field: ${key}`);
      sets.push(`${COLS[key]} = ?`);
      values.push(value as string | number | null);
    }
    if (sets.length > 0) {
      this.db.run(`UPDATE progress SET ${sets.join(', ')}, updated_at = ? WHERE id = 1`, [
        ...values,
        Date.now(),
      ]);
    }
    return this.get();
  }
}
