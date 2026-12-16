/**
 * Overrides (plan.md 9.5): sick, travel, exams, or leave-me-alone.
 *
 * While one is active the user keeps the player, not the punishments: missed
 * days cannot cut xp/gold/streak, interrupts stay off, questions stay quiet,
 * and the active day is shrunk to the smallest remaining commitment.
 */
import type { SqlDatabase } from '../data/db/driver';
import { SettingsRepo } from '../data/repositories/settings';
import { compareLocalDate } from '../engine/clock';
import { appDayFor } from './appSettings';

export const OVERRIDE_KINDS = ['sick', 'travel', 'exams', 'leave_me_alone'] as const;
export type OverrideKind = (typeof OVERRIDE_KINDS)[number];

export interface OverrideState {
  active: true;
  kind: OverrideKind;
  startedAt: number;
  /** Inclusive local date after which the override ends, or null for open-ended. */
  until?: string | null;
}

const OVERRIDE_KEY = 'override';

function parseStored(value: unknown): OverrideState | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  if (row.active !== true) return null;
  const rawKind = typeof row.kind === 'string' ? row.kind : 'sick';
  const kind = (OVERRIDE_KINDS as readonly string[]).includes(rawKind)
    ? (rawKind as OverrideKind)
    : 'sick';
  const until = typeof row.until === 'string' ? row.until : null;
  const startedAt = typeof row.startedAt === 'number' ? row.startedAt : 0;
  return { active: true, kind, startedAt, until };
}

/** Pure check for already-hydrated settings values; useful outside the database. */
export function isOverrideActive(value: unknown, today: string): boolean {
  const stored = parseStored(value);
  if (!stored) return false;
  return !stored.until || compareLocalDate(today, stored.until) <= 0;
}

/** Latest override without mutating its stored expiry. */
export function activeOverride(db: SqlDatabase, now: Date = new Date()): OverrideState | null {
  const today = appDayFor(db, now);
  const stored = parseStored(new SettingsRepo(db).get<unknown>(OVERRIDE_KEY));
  return stored && isOverrideActive(stored, today) ? stored : null;
}

export function setOverride(
  db: SqlDatabase,
  kind: OverrideKind,
  until: string | null,
  now: Date = new Date(),
): OverrideState {
  if (until && !/^\d{4}-\d{2}-\d{2}$/.test(until)) {
    throw new Error('Override end date must be YYYY-MM-DD.');
  }
  if (until && compareLocalDate(until, appDayFor(db, now)) < 0) {
    throw new Error('Override end date cannot be before today.');
  }
  const value: OverrideState = { active: true, kind, startedAt: now.getTime(), until };
  new SettingsRepo(db).set(OVERRIDE_KEY, value);
  applyOverrideToDate(db, appDayFor(db, now), now);
  return value;
}

export function clearOverride(db: SqlDatabase): void {
  new SettingsRepo(db).delete(OVERRIDE_KEY);
}

/**
 * Reduce today's open commitments to a single small one. Kept separate so an
 * override that is switched on from settings takes effect immediately, and a
 * boot into an active override gets the same treatment.
 */
export function applyOverrideToDate(
  db: SqlDatabase,
  localDate: string,
  now: Date = new Date(),
): number {
  const rows = db.all<{
    id: string;
    intensity: number;
    effort_min: number;
    is_boss: number;
    state: string;
    floor_index: number | null;
  }>(
    `SELECT id, intensity, effort_min, is_boss, state, floor_index
     FROM quests
     WHERE local_date = ? AND state IN ('offered', 'accepted', 'in_progress')`,
    [localDate],
  );
  if (rows.length <= 1) return 0;

  const keep =
    rows.find((row) => row.state === 'in_progress') ??
    [...rows].sort((a, b) => {
      // Prefer the smallest, non-boss action; stable for already-started work.
      if (a.is_boss !== b.is_boss) return a.is_boss - b.is_boss;
      if (a.intensity !== b.intensity) return a.intensity - b.intensity;
      if (a.effort_min !== b.effort_min) return a.effort_min - b.effort_min;
      return (
        (a.floor_index ?? Number.MAX_SAFE_INTEGER) - (b.floor_index ?? Number.MAX_SAFE_INTEGER)
      );
    })[0]!;

  const expire = rows.filter((row) => row.id !== keep.id).map((row) => row.id);
  if (expire.length === 0) return 0;
  const placeholders = expire.map(() => '?').join(',');
  db.run(
    `UPDATE quests SET state = 'expired', ended_at = ?
     WHERE id IN (${placeholders})`,
    [now.getTime(), ...expire],
  );
  return expire.length;
}

/** Applies shrink semantics on boot or when the override is activated. */
export function applyActiveOverride(db: SqlDatabase, now: Date = new Date()): boolean {
  if (!activeOverride(db, now)) return false;
  applyOverrideToDate(db, appDayFor(db, now), now);
  return true;
}
