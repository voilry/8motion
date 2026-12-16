import { freshTestDb } from '../data/testUtils';
import { SettingsRepo } from '../data/repositories/settings';
import { ProgressRepo } from '../data/repositories/progress';
import {
  appDayFor,
  changeMode,
  changePersona,
  DEFAULT_SCHEDULE,
  readSchedule,
  scheduledPlanDates,
  writeSchedule,
  type ScheduleSettings,
} from './appSettings';

const NOW = new Date(2026, 2, 16, 12).getTime();
const WEEK = 7 * 24 * 60 * 60 * 1000;

describe('schedule settings', () => {
  it('uses safe defaults and persists every schedule value canonically', () => {
    const db = freshTestDb();
    expect(readSchedule(db)).toEqual(DEFAULT_SCHEDULE);

    const next: ScheduleSettings = {
      completeDayTime: '20:45',
      planLengthDays: 2,
      morningRevealTime: '06:15',
      dayBoundaryHour: 6,
      quietHours: { start: '23:00', end: '05:30' },
      autoRun: false,
    };
    expect(writeSchedule(db, next)).toEqual(next);
    expect(new ProgressRepo(db).get().planLengthDays).toBe(2);
    expect(new SettingsRepo(db).get('plan_length_days')).toBe(2);
    expect(scheduledPlanDates(db, '2026-03-17')).toEqual(['2026-03-17', '2026-03-18']);
    expect(appDayFor(db, new Date(2026, 2, 16, 5, 0))).toBe('2026-03-15');
  });

  it('rejects invalid values instead of persisting a broken schedule', () => {
    const db = freshTestDb();
    expect(() =>
      writeSchedule(db, { ...DEFAULT_SCHEDULE, planLengthDays: 3 } as unknown as ScheduleSettings),
    ).toThrow('one or two days');
    expect(() => writeSchedule(db, { ...DEFAULT_SCHEDULE, completeDayTime: '25:00' })).toThrow(
      'HH:mm',
    );
    expect(readSchedule(db)).toEqual(DEFAULT_SCHEDULE);
  });
});

describe('mode and persona choices', () => {
  it('sets and respects the seven-day lock while allowing upgrades', () => {
    const db = freshTestDb();
    const hard = changeMode(db, 'hard', NOW);
    expect(hard.ok).toBe(true);
    if (!hard.ok) return;
    expect(hard.progress.modeLockedUntil).toBe(NOW + WEEK);

    const lowered = changeMode(db, 'standard', NOW + 1000);
    expect(lowered).toEqual({ ok: false, reason: 'locked', lockedUntil: NOW + WEEK });
    expect(new ProgressRepo(db).get().mode).toBe('hard');

    const raised = changeMode(db, 'no_mercy', NOW + 2000);
    expect(raised.ok).toBe(true);
    if (!raised.ok) return;
    expect(raised.progress.modeLockedUntil).toBe(NOW + 2000 + WEEK);

    const afterLock = changeMode(db, 'hard', NOW + 2000 + WEEK);
    expect(afterLock.ok).toBe(true);
    if (!afterLock.ok) return;
    expect(afterLock.progress.mode).toBe('hard');
    expect(afterLock.progress.modeLockedUntil).toBe(NOW + 2000 + WEEK + WEEK);
  });

  it('persists persona without creating a mode lock', () => {
    const db = freshTestDb();
    const changed = changePersona(db, 'sarcastic');
    expect(changed.persona).toBe('sarcastic');
    expect(changed.modeLockedUntil).toBeNull();
  });
});
