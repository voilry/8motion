/**
 * Board view-model tests: plan JSON × quest rows → what the screens render.
 */
import { freshTestDb } from '../data/testUtils';
import { PlansRepo } from '../data/repositories/plans';
import { QuestsRepo } from '../data/repositories/quests';
import { VALID_PLAN } from '../engine/plan/fixtures';
import { compilePlan, type CompiledPlan } from '../engine/plan/compile';
import type { SqlDatabase } from '../data/db/driver';
import {
  currentQuest,
  dayIsDone,
  deadlineMs,
  floorStates,
  loadDayBoard,
  loadQuestDetail,
  remainingMs,
  timerFraction,
  visibleQuests,
} from './gamePlan';
import { sweepExpiredQuests } from './questActions';

const DATE = '2026-03-16';

function seed(db: SqlDatabase): CompiledPlan {
  const plan = { ...VALID_PLAN, forDates: [DATE] };
  const compiled = compilePlan(plan);
  new PlansRepo(db).insertCompiled(plan, compiled);
  return compiled;
}

function byKey(compiled: CompiledPlan, key: string) {
  const q = compiled.quests.find((x) => x.key === key);
  if (!q) throw new Error(`no quest ${key}`);
  return q;
}

function board(db: SqlDatabase) {
  const b = loadDayBoard(db, DATE);
  if (!b) throw new Error('no board');
  return b;
}

describe('loadDayBoard', () => {
  it('returns null when there is no plan for the date', () => {
    expect(loadDayBoard(freshTestDb(), DATE)).toBeNull();
  });

  it('joins the plan with quest rows: setup first, sealed boss hidden', () => {
    const db = freshTestDb();
    seed(db);
    const b = board(db);
    expect(b.dungeonName).toBe('The Morning Deep');
    expect(b.dungeonRank).toBe('D');
    // Evidence gate (T7.8): the fixture insight claims ≥1 completion, and
    // none has happened yet on a fresh board.
    expect(b.insight).toBeNull();

    const vis = visibleQuests(b);
    expect(vis.map((q) => q.kind)).toEqual(['setup', 'normal', 'normal']);
    // The boss exists on the board but stays sealed until its event fires.
    expect(b.quests.some((q) => q.isBoss)).toBe(true);
    expect(b.quests.find((q) => q.isBoss)?.state).toBe('sealed');
  });
});

describe('floor progression', () => {
  it('moves current → cleared/locked/expired as quests advance', () => {
    const db = freshTestDb();
    seed(db);
    const repo = new QuestsRepo(db);

    const vis = visibleQuests(board(db));
    let states = floorStates(vis);
    expect(states.get(vis[0]!.id)).toBe('current');
    expect(states.get(vis[1]!.id)).toBe('locked');
    expect(states.get(vis[2]!.id)).toBe('locked');

    repo.setState(vis[0]!.id, 'completed', { endedAt: 1 });
    const vis2 = visibleQuests(board(db));
    states = floorStates(vis2);
    expect(states.get(vis2[0]!.id)).toBe('cleared');
    expect(states.get(vis2[1]!.id)).toBe('current');
    expect(states.get(vis2[2]!.id)).toBe('locked');

    repo.setState(vis2[1]!.id, 'expired', { endedAt: 2 });
    const vis3 = visibleQuests(board(db));
    states = floorStates(vis3);
    expect(states.get(vis3[1]!.id)).toBe('expired');
    expect(states.get(vis3[2]!.id)).toBe('current');
    expect(currentQuest(board(db))?.id).toBe(vis3[2]!.id);
    expect(dayIsDone(board(db))).toBe(false);

    repo.setState(vis3[2]!.id, 'completed', { endedAt: 3 });
    expect(dayIsDone(board(db))).toBe(true);
    expect(currentQuest(board(db))).toBeNull();
  });
});

describe('loadQuestDetail', () => {
  it('joins a single quest with its plan metadata', () => {
    const db = freshTestDb();
    const compiled = seed(db);
    const q = byKey(compiled, 'floor-2');
    const detail = loadQuestDetail(db, q.id);
    expect(detail?.difficulty).toBe(3);
    expect(detail?.rewardMultiplier).toBeCloseTo(1.1);
    expect(detail?.dungeonName).toBe('The Morning Deep');
    expect(detail?.targetValue).toBe(45);
    expect(detail?.targetUnit).toBe('minutes');
    expect(detail?.twoMinVersion).toBe('Open the document and write one sentence');
    expect(loadQuestDetail(db, 'missing-id')).toBeNull();
  });
});

describe('timers', () => {
  it('derives the deadline and fill fraction from the start timestamp', () => {
    const db = freshTestDb();
    const compiled = seed(db);
    const q = byKey(compiled, 'floor-1'); // finish_by atClockTime 08:30
    const start = new Date(2026, 2, 16, 8, 0, 0).getTime();
    new QuestsRepo(db).setState(q.id, 'in_progress', { startedAt: start });

    const detail = loadQuestDetail(db, q.id)!;
    expect(detail.timer.type).toBe('finish_by');
    const deadline = deadlineMs(detail)!;
    expect(deadline).toBe(new Date(2026, 2, 16, 8, 30, 0).getTime());
    expect(remainingMs(detail, start + 15 * 60_000)).toBe(15 * 60_000);
    expect(timerFraction(detail, start)).toBe(0);
    expect(timerFraction(detail, start + 15 * 60_000)).toBeCloseTo(0.5, 5);
    expect(timerFraction(detail, deadline + 60_000)).toBe(1);
  });

  it('treats a quest started after its clock deadline as already late', () => {
    const db = freshTestDb();
    const compiled = seed(db);
    const q = byKey(compiled, 'floor-1'); // finish_by atClockTime 08:30
    const start = new Date(2026, 2, 16, 12, 0, 0).getTime(); // started at noon
    new QuestsRepo(db).setState(q.id, 'in_progress', { startedAt: start });
    const detail = loadQuestDetail(db, q.id)!;
    // The deadline is 08:30 on the day it was started — not tomorrow.
    expect(deadlineMs(detail)).toBe(new Date(2026, 2, 16, 8, 30, 0).getTime());
    expect(remainingMs(detail, start)!).toBeLessThan(0);
    expect(timerFraction(detail, start)).toBe(1);
    expect(sweepExpiredQuests(db, start + 60_000)).toContain(q.id);
    expect(new QuestsRepo(db).get(q.id)!.state).toBe('expired');
  });

  it('has no running countdown for start_within timers', () => {
    const db = freshTestDb();
    const compiled = seed(db);
    const q = byKey(compiled, 'floor-2'); // start_within 180
    const start = new Date(2026, 2, 16, 8, 0, 0).getTime();
    new QuestsRepo(db).setState(q.id, 'in_progress', { startedAt: start });
    const detail = loadQuestDetail(db, q.id)!;
    expect(remainingMs(detail, start + 1000)).toBeNull();
    expect(timerFraction(detail, start + 1000)).toBeNull();
  });
});
