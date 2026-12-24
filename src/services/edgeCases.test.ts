/**
 * Edge cases required by T11.5 beyond pure DST helpers (clock.test.ts):
 * zone travel, manual clock changes, and process death mid-quest/mid-close.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { freshTestDb } from '../data/testUtils';
import { createNodeSqliteDatabase } from '../data/db/nodeSqlite';
import { applyPragmas, type SqlDatabase } from '../data/db/driver';
import { migrate } from '../data/db/migrate';
import { DaysRepo } from '../data/repositories/days';
import { LedgerRepo } from '../data/repositories/ledger';
import { PlansRepo } from '../data/repositories/plans';
import { ProgressRepo } from '../data/repositories/progress';
import { QuestsRepo } from '../data/repositories/quests';
import { MetaRepo } from '../data/repositories/settings';
import { VALID_PLAN } from '../engine/plan/fixtures';
import { compilePlan } from '../engine/plan/compile';
import { appDayOf } from '../engine/clock';
import { ONBOARDING_COMPLETE_KEY } from './onboarding';
import { DEFAULT_SCHEDULE, writeSchedule } from './appSettings';
import { autoRunDueState } from './autoRun';
import { closeDayFor } from './closeDay';
import { reconcileOnOpen } from './dayLifecycle';
import { completeQuest, startQuest, sweepExpiredQuests } from './questActions';

const DATE = '2026-03-16';

function seedPlan(db: SqlDatabase, dates: string[] = [DATE]) {
  const plan = { ...VALID_PLAN, forDates: dates };
  const compiled = compilePlan(plan);
  new PlansRepo(db).insertCompiled(plan, compiled);
  return compiled;
}

function questId(db: SqlDatabase, key: string): string {
  const row = db.first<{ id: string }>('SELECT id FROM quests WHERE local_key = ?', [key]);
  if (!row) throw new Error(`missing quest ${key}`);
  return row.id;
}

describe('zone travel and clock changes (T11.5)', () => {
  it('maps the 04:00 boundary to the previous app day in local time', () => {
    expect(appDayOf(new Date(2026, 2, 16, 3, 59))).toBe('2026-03-15');
    expect(appDayOf(new Date(2026, 2, 16, 4, 0))).toBe('2026-03-16');
  });

  it('travel east skips no local day and flags the unclosed day instead of penalizing', () => {
    const db = freshTestDb();
    // Opened in New York on the evening of the 15th; next open in Tokyo on
    // the morning of the 16th (same real trip, new local date).
    const first = reconcileOnOpen(db, new Date(2026, 2, 15, 22));
    expect(first.today).toBe('2026-03-15');
    expect(first.newlyMissed).toEqual([]);

    const second = reconcileOnOpen(db, new Date(2026, 2, 16, 11));
    expect(second.today).toBe('2026-03-16');
    expect(second.newlyMissed).toEqual([]);
    expect(second.penaltyApplied).toBe(false);
    expect(second.pendingCloseDate).toBe('2026-03-15');
    expect(new DaysRepo(db).getByDate('2026-03-15')?.state).toBe('active');
  });

  it('evaluates a manually changed clock against the current local day', () => {
    const db = freshTestDb();
    new MetaRepo(db).set(ONBOARDING_COMPLETE_KEY, '1');
    writeSchedule(db, {
      ...DEFAULT_SCHEDULE,
      completeDayTime: '21:30',
      autoRun: true,
    });
    const days = new DaysRepo(db);
    days.ensure(DATE);
    days.markOpened(DATE, new Date(2026, 2, 16, 8).getTime());

    // Clock moved backward before the close time: not due.
    expect(autoRunDueState(db, new Date(2026, 2, 16, 20))).toEqual({
      due: false,
      reason: 'not_past_time',
    });
    // Moved forward past close time on the same day: due.
    expect(autoRunDueState(db, new Date(2026, 2, 16, 22))).toEqual({
      due: true,
      today: DATE,
    });
    // Clock moved backward again: still not due.
    expect(autoRunDueState(db, new Date(2026, 2, 16, 20))).toEqual({
      due: false,
      reason: 'not_past_time',
    });
    // Jumped past the 04:00 boundary into the next day: the active row is the
    // previous day, so auto-run refuses to close the wrong date.
    expect(autoRunDueState(db, new Date(2026, 2, 17, 22))).toEqual({
      due: false,
      reason: 'no_active_day',
    });
  });

  it('closing a day does not touch a different local date after travel', () => {
    const db = freshTestDb();
    seedPlan(db, ['2026-03-15']);
    const days = new DaysRepo(db);
    days.ensure('2026-03-15');
    days.markOpened('2026-03-15', new Date(2026, 2, 15, 8).getTime());
    days.ensure('2026-03-16');
    days.markOpened('2026-03-16', new Date(2026, 2, 16, 8).getTime());

    const closed = closeDayFor(db, '2026-03-15', { now: new Date(2026, 2, 16, 9).getTime() });
    expect(closed.alreadyClosed).toBe(false);
    expect(days.getByDate('2026-03-15')?.state).toBe('closed');
    expect(days.getByDate('2026-03-16')?.state).toBe('active');
  });
});

describe('process death mid-quest (T11.5)', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), '8motion-quest-'));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  function open(path: string): SqlDatabase {
    const db = createNodeSqliteDatabase(path);
    applyPragmas(db);
    migrate(db);
    return db;
  }

  it('keeps an in-progress quest and pays it once after a kill and reopen', () => {
    const path = join(dir, 'quest.db');
    let db = open(path);
    seedPlan(db);
    const floorId = questId(db, 'floor-1');
    const setupId = questId(db, 'quest-setup-1');
    expect(startQuest(db, setupId, new Date(2026, 2, 16, 6, 50).getTime()).ok).toBe(true);
    expect(completeQuest(db, setupId, new Date(2026, 2, 16, 6, 55).getTime()).ok).toBe(true);
    expect(startQuest(db, floorId, new Date(2026, 2, 16, 7, 0).getTime()).ok).toBe(true);
    // Process dies here without finishing the quest.
    db.close();

    db = open(path);
    const row = new QuestsRepo(db).get(floorId)!;
    expect(row.state).toBe('in_progress');
    expect(row.started_at).toBe(new Date(2026, 2, 16, 7, 0).getTime());
    // Restarting does not reset the timer or duplicate state.
    expect(startQuest(db, floorId, new Date(2026, 2, 16, 7, 10).getTime())).toEqual({
      ok: false,
      reason: 'not_startable',
    });
    expect(sweepExpiredQuests(db, new Date(2026, 2, 16, 7, 30).getTime())).toEqual([]);
    expect(completeQuest(db, floorId, new Date(2026, 2, 16, 7, 40).getTime())).toMatchObject({
      ok: true,
      late: false,
    });
    // Replaying the completion is harmless.
    expect(completeQuest(db, floorId, new Date(2026, 2, 16, 7, 41).getTime())).toMatchObject({
      ok: false,
      reason: 'not_in_progress',
    });

    const closed = closeDayFor(db, DATE, { now: new Date(2026, 2, 16, 8).getTime() });
    expect(closed.alreadyClosed).toBe(false);
    expect(closed.completed).toBe(2);
    const xp = new LedgerRepo(db).balance('xp');
    expect(xp).toBeGreaterThan(0);

    db.close();
    db = open(path);
    expect(closeDayFor(db, DATE, { now: new Date(2026, 2, 16, 9).getTime() }).alreadyClosed).toBe(
      true,
    );
    expect(new LedgerRepo(db).balance('xp')).toBe(xp);
    db.close();
  });

  it('expires a quest whose deadline passed while the app was dead', () => {
    const path = join(dir, 'expire.db');
    let db = open(path);
    seedPlan(db);
    const floorId = questId(db, 'floor-1');
    expect(startQuest(db, floorId, new Date(2026, 2, 16, 7, 0).getTime()).ok).toBe(true);
    db.close();

    db = open(path);
    // 08:30 deadline passed while dead.
    expect(sweepExpiredQuests(db, new Date(2026, 2, 16, 9, 0).getTime())).toEqual([floorId]);
    expect(new QuestsRepo(db).get(floorId)?.state).toBe('expired');
    expect(completeQuest(db, floorId, new Date(2026, 2, 16, 9, 5).getTime())).toMatchObject({
      ok: false,
      reason: 'not_in_progress',
    });
    db.close();
  });
});

describe('process death mid-close (T11.5)', () => {
  it('rolls back a partial close and lets a retry pay exactly once', () => {
    const db = freshTestDb();
    const compiled = seedPlan(db);
    const setupId = questId(db, 'quest-setup-1');
    const floorId = questId(db, 'floor-1');
    const morning = new Date(2026, 2, 16, 6, 50).getTime();
    expect(startQuest(db, setupId, morning).ok).toBe(true);
    expect(completeQuest(db, setupId, morning + 60_000).ok).toBe(true);
    expect(startQuest(db, floorId, morning + 120_000).ok).toBe(true);
    expect(completeQuest(db, floorId, morning + 180_000).ok).toBe(true);

    let ledgerInserts = 0;
    const crashing: SqlDatabase = {
      exec: (sql) => db.exec(sql),
      all: (sql, params) => db.all(sql, params),
      first: (sql, params) => db.first(sql, params),
      run: (sql, params) => {
        if (sql.startsWith('INSERT INTO ledger')) {
          ledgerInserts += 1;
          if (ledgerInserts === 2) throw new Error('process killed');
        }
        return db.run(sql, params);
      },
      close: () => undefined,
    };

    expect(() => closeDayFor(crashing, DATE, { now: morning + 600_000 })).toThrow(
      'process killed',
    );
    expect(new LedgerRepo(db).balance('xp')).toBe(0);
    expect(new LedgerRepo(db).balance('gold')).toBe(0);
    expect(new DaysRepo(db).getByDate(DATE)?.state).not.toBe('closed');
    expect(new ProgressRepo(db).get().streak).toBe(0);

    const retried = closeDayFor(db, DATE, { now: morning + 700_000 });
    expect(retried.alreadyClosed).toBe(false);
    expect(retried.completed).toBe(2);
    expect(compiled.quests.length).toBeGreaterThan(0);
    const xp = new LedgerRepo(db).balance('xp');
    expect(xp).toBe(retried.xpEarned - retried.xpLost);

    const again = closeDayFor(db, DATE, { now: morning + 800_000 });
    expect(again.alreadyClosed).toBe(true);
    expect(new LedgerRepo(db).balance('xp')).toBe(xp);
  });
});
