/**
 * Typed application settings and canonical progress choices.
 *
 * The settings table stores schedule/UI values. Mode, persona and plan length
 * also live on the progress row because prompts, penalties and plan generation
 * read that canonical state. Writes keep both representations in sync.
 */
import type { SqlDatabase } from '../data/db/driver';
import { withTransaction } from '../data/db/driver';
import { SettingsRepo } from '../data/repositories/settings';
import { ProgressRepo, type ProgressRow } from '../data/repositories/progress';
import { appDayOf, addLocalDays } from '../engine/clock';
import { DEFAULTS } from '../engine/constants';
import { canLowerMode, lockExpiryFor } from '../engine/economy/penalties';
import type { LocalDate, Mode, Persona } from '../engine/types';

export interface QuietHoursSetting {
  start: string;
  end: string;
}

export interface ScheduleSettings {
  completeDayTime: string;
  planLengthDays: 1 | 2;
  morningRevealTime: string;
  dayBoundaryHour: number;
  quietHours: QuietHoursSetting;
  autoRun: boolean;
}

export const DEFAULT_SCHEDULE: ScheduleSettings = {
  completeDayTime: DEFAULTS.completeDayTime,
  planLengthDays: DEFAULTS.planLengthDays,
  morningRevealTime: DEFAULTS.morningRevealTime,
  dayBoundaryHour: DEFAULTS.dayBoundaryHour,
  quietHours: { ...DEFAULTS.quietHours },
  autoRun: DEFAULTS.autoRun,
};

const TIME_RE = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

export function isClockTime(value: unknown): value is string {
  return typeof value === 'string' && TIME_RE.test(value);
}

function validBoundary(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 23;
}

function validPlanLength(value: unknown): value is 1 | 2 {
  return value === 1 || value === 2;
}

function validQuietHours(value: unknown): value is QuietHoursSetting {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<QuietHoursSetting>;
  return isClockTime(candidate.start) && isClockTime(candidate.end);
}

export function readSchedule(db: SqlDatabase): ScheduleSettings {
  const settings = new SettingsRepo(db);
  const progress = new ProgressRepo(db).get();
  const completeDayTime = settings.get<unknown>('complete_day_time');
  const morningRevealTime = settings.get<unknown>('morning_reveal_time');
  const dayBoundary = settings.get<unknown>('day_boundary');
  const quietHours = settings.get<unknown>('quiet_hours');
  const autoRun = settings.get<unknown>('auto_run');
  return {
    completeDayTime: isClockTime(completeDayTime)
      ? completeDayTime
      : DEFAULT_SCHEDULE.completeDayTime,
    planLengthDays: validPlanLength(progress.planLengthDays)
      ? progress.planLengthDays
      : DEFAULT_SCHEDULE.planLengthDays,
    morningRevealTime: isClockTime(morningRevealTime)
      ? morningRevealTime
      : DEFAULT_SCHEDULE.morningRevealTime,
    dayBoundaryHour: validBoundary(dayBoundary) ? dayBoundary : DEFAULT_SCHEDULE.dayBoundaryHour,
    quietHours: validQuietHours(quietHours)
      ? { start: quietHours.start, end: quietHours.end }
      : { ...DEFAULT_SCHEDULE.quietHours },
    autoRun: typeof autoRun === 'boolean' ? autoRun : DEFAULT_SCHEDULE.autoRun,
  };
}

export function writeSchedule(db: SqlDatabase, input: ScheduleSettings): ScheduleSettings {
  if (!isClockTime(input.completeDayTime)) throw new Error('Complete Day time must be HH:mm.');
  if (!isClockTime(input.morningRevealTime)) throw new Error('Morning reveal time must be HH:mm.');
  if (!validBoundary(input.dayBoundaryHour))
    throw new Error('Day boundary must be an hour from 0 to 23.');
  if (!validPlanLength(input.planLengthDays))
    throw new Error('Plan length must be one or two days.');
  if (!validQuietHours(input.quietHours)) throw new Error('Quiet hours must use HH:mm.');
  if (typeof input.autoRun !== 'boolean') throw new Error('Auto-run must be on or off.');

  withTransaction(db, () => {
    const settings = new SettingsRepo(db);
    settings.set('complete_day_time', input.completeDayTime);
    settings.set('plan_length_days', input.planLengthDays);
    settings.set('morning_reveal_time', input.morningRevealTime);
    settings.set('day_boundary', input.dayBoundaryHour);
    settings.set('quiet_hours', input.quietHours);
    settings.set('auto_run', input.autoRun);
    new ProgressRepo(db).patch({ planLengthDays: input.planLengthDays });
  });
  return readSchedule(db);
}

export function readDayBoundary(db: SqlDatabase): number {
  return readSchedule(db).dayBoundaryHour;
}

export function appDayFor(db: SqlDatabase, now: Date = new Date()): LocalDate {
  return appDayOf(now, readDayBoundary(db));
}

/** Dates a planner should cover, starting at the first day that needs a plan. */
export function scheduledPlanDates(db: SqlDatabase, firstDate: LocalDate): LocalDate[] {
  const length = readSchedule(db).planLengthDays;
  return Array.from({ length }, (_, index) => addLocalDays(firstDate, index));
}

export type ModeChangeResult =
  { ok: true; progress: ProgressRow } | { ok: false; reason: 'locked'; lockedUntil: number };

const MODE_RANK: Record<Mode, number> = { standard: 0, hard: 1, no_mercy: 2 };

export function changeMode(
  db: SqlDatabase,
  desired: Mode,
  now: number = Date.now(),
): ModeChangeResult {
  const repo = new ProgressRepo(db);
  const current = repo.get();
  if (desired === current.mode) return { ok: true, progress: current };
  const permission = canLowerMode(current.mode, desired, current.modeLockedUntil ?? undefined, now);
  if (!permission.allowed) {
    return { ok: false, reason: 'locked', lockedUntil: current.modeLockedUntil ?? now };
  }

  const modeLockedUntil =
    desired === 'standard'
      ? null
      : MODE_RANK[desired] !== MODE_RANK[current.mode]
        ? lockExpiryFor(now)
        : current.modeLockedUntil;
  return { ok: true, progress: repo.patch({ mode: desired, modeLockedUntil }) };
}

export function changePersona(db: SqlDatabase, persona: Persona): ProgressRow {
  return new ProgressRepo(db).patch({ persona });
}
