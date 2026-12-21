/**
 * Auto-run and app-open catch-up tests (agent.md 15.3, T10.3/T10.4).
 * The worker is deterministic here: network, provider and planning are
 * injected, so every condition can be exercised without native modules.
 */
import { freshTestDb } from '../data/testUtils';
import { DaysRepo } from '../data/repositories/days';
import { LedgerRepo } from '../data/repositories/ledger';
import { PlansRepo } from '../data/repositories/plans';
import { MetaRepo, SettingsRepo } from '../data/repositories/settings';
import { compilePlan } from '../engine/plan/compile';
import { VALID_PLAN } from '../engine/plan/fixtures';
import type { Plan } from '../engine/types';
import { isRunLocked } from '../ai/runLock';
import { DEFAULT_SCHEDULE, writeSchedule } from './appSettings';
import { ONBOARDING_COMPLETE_KEY } from './onboarding';
import {
  autoRunDueState,
  catchUpNavigation,
  runAppOpenCatchUp,
  runAutoRun,
} from './autoRun';
import type { EnsurePlanResult } from './planning';
import { startQuest, completeQuest } from './questActions';

const TODAY = '2026-03-16';
const YESTERDAY = '2026-03-15';
const TOMORROW = '2026-03-17';
const at = (day: number, hour: number, minute = 0) => new Date(2026, 2, day, hour, minute, 0, 0);
const todayAt = (hour: number, minute = 0) => at(16, hour, minute);

let planCounter = 0;

function insertPlan(
  db: ReturnType<typeof freshTestDb>,
  dates: string[],
  planId = `plan-auto-${++planCounter}`,
): Plan {
  const base = JSON.parse(JSON.stringify(VALID_PLAN)) as Plan;
  const plan: Plan = {
    ...base,
    planId,
    forDates: dates,
    generatedAt: todayAt(12).getTime(),
  };
  new PlansRepo(db).insertCompiled(plan, compilePlan(plan));
  return plan;
}

function readyDb(options: { autoRun?: boolean; activeDay?: boolean } = {}) {
  const db = freshTestDb();
  new MetaRepo(db).set(ONBOARDING_COMPLETE_KEY, '1');
  writeSchedule(db, {
    ...DEFAULT_SCHEDULE,
    completeDayTime: '21:30',
    autoRun: options.autoRun ?? true,
  });
  if (options.activeDay ?? true) {
    const days = new DaysRepo(db);
    days.ensure(TODAY);
    days.markOpened(TODAY, todayAt(8).getTime());
  }
  return db;
}

const plannerThatWrites = () =>
  jest.fn(async (db: ReturnType<typeof freshTestDb>, dates: string[]): Promise<EnsurePlanResult> => {
    const plan = insertPlan(db, dates);
    return { status: 'submitted', planId: plan.planId };
  });

describe('autoRunDueState', () => {
  it('requires onboarding, the toggle, the time and an active day', () => {
    expect(autoRunDueState(freshTestDb(), todayAt(22))).toEqual({
      due: false,
      reason: 'onboarding_incomplete',
    });

    const disabled = readyDb({ autoRun: false });
    expect(autoRunDueState(disabled, todayAt(22))).toEqual({ due: false, reason: 'disabled' });

    const early = readyDb();
    expect(autoRunDueState(early, todayAt(20))).toEqual({
      due: false,
      reason: 'not_past_time',
    });

    const closed = readyDb({ activeDay: false });
    expect(autoRunDueState(closed, todayAt(22))).toEqual({ due: false, reason: 'no_active_day' });

    expect(autoRunDueState(readyDb(), todayAt(22))).toEqual({ due: true, today: TODAY });
  });
});

describe('runAutoRun', () => {
  it('closes as auto_closed through the payout path, plans the next day and reconciles', async () => {
    const db = readyDb();
    insertPlan(db, [TODAY], 'plan-auto-today');
    const row = db.first<{ id: string }>(
      "SELECT id FROM quests WHERE local_date = ? AND local_key = 'floor-1'",
      [TODAY],
    )!;
    startQuest(db, row.id, todayAt(12).getTime());
    expect(completeQuest(db, row.id, todayAt(12, 5).getTime()).ok).toBe(true);
    const next = db.first<{ id: string }>(
      "SELECT id FROM quests WHERE local_date = ? AND local_key = 'floor-2'",
      [TODAY],
    )!;
    startQuest(db, next.id, todayAt(12, 10).getTime());
    expect(completeQuest(db, next.id, todayAt(12, 15).getTime()).ok).toBe(true);

    const plan = plannerThatWrites();
    const reconcile = jest.fn(async () => undefined);
    const result = await runAutoRun(db, {
      now: todayAt(22),
      providerConfigured: async () => true,
      network: async () => ({ isConnected: true, isInternetReachable: true }),
      plan,
      reconcile,
    });

    expect(result).toMatchObject({ ran: true, reason: 'ran', closedDate: TODAY });
    expect(result.close?.completed).toBe(2);
    expect(new DaysRepo(db).getByDate(TODAY)?.state).toBe('auto_closed');
    expect(new LedgerRepo(db).balance('xp')).toBeGreaterThan(0);
    expect(plan).toHaveBeenCalledWith(db, [TOMORROW], todayAt(22));
    expect(new SettingsRepo(db).get('reveal_pending_date')).toBe(TOMORROW);
    expect(reconcile).toHaveBeenCalledWith(db, todayAt(22));

    const xp = new LedgerRepo(db).balance('xp');
    const again = await runAutoRun(db, {
      now: todayAt(22, 5),
      providerConfigured: async () => true,
      network: async () => ({ isConnected: true, isInternetReachable: true }),
      plan,
      reconcile,
    });
    expect(again).toMatchObject({ ran: false, reason: 'no_active_day' });
    expect(plan).toHaveBeenCalledTimes(1);
    expect(new LedgerRepo(db).balance('xp')).toBe(xp);
  });

  it('keeps a failed planning run honest and lets catch-up retry it', async () => {
    const db = readyDb();
    const plan = jest.fn(
      async (): Promise<EnsurePlanResult> => ({ status: 'failed', planId: null }),
    );
    const reconcile = jest.fn(async () => undefined);

    const result = await runAutoRun(db, {
      now: todayAt(22),
      providerConfigured: async () => true,
      network: async () => ({ isConnected: true }),
      plan,
      reconcile,
    });

    expect(result.ran).toBe(true);
    expect(result.plan?.status).toBe('failed');
    expect(result.reveal).toMatchObject({ revealNow: false, pendingDate: null });
    expect(new SettingsRepo(db).get('reveal_pending_date')).toBeUndefined();
    expect(reconcile).toHaveBeenCalledTimes(1);
  });

  it('exits harmlessly when the provider, network or nightly lock blocks it', async () => {
    const db = readyDb();
    const plan = jest.fn();
    const reconcile = jest.fn();
    const base = { now: todayAt(22), plan, reconcile };

    const unconfigured = await runAutoRun(db, {
      ...base,
      providerConfigured: async () => false,
      network: async () => ({ isConnected: true }),
    });
    expect(unconfigured).toMatchObject({ ran: false, reason: 'provider_unconfigured' });

    const offline = await runAutoRun(db, {
      ...base,
      providerConfigured: async () => true,
      network: async () => ({ isConnected: true, isInternetReachable: false }),
    });
    expect(offline).toMatchObject({ ran: false, reason: 'offline' });

    db.run(
      `INSERT INTO ai_runs (id, kind, started_at, model, tokens_in, tokens_out, status)
       VALUES ('run-auto-lock', 'nightly', ?, NULL, 0, 0, 'running')`,
      [todayAt(22).getTime() - 60_000],
    );
    const locked = await runAutoRun(db, {
      ...base,
      providerConfigured: async () => true,
      network: async () => ({ isConnected: true }),
    });
    expect(locked).toMatchObject({ ran: false, reason: 'already_running' });

    expect(plan).not.toHaveBeenCalled();
    expect(reconcile).not.toHaveBeenCalled();
    expect(new DaysRepo(db).getByDate(TODAY)?.state).toBe('active');
  });
});

describe('runAppOpenCatchUp', () => {
  it('clears a stale pending reveal without inventing a plan', async () => {
    const db = freshTestDb();
    new SettingsRepo(db).set('reveal_pending_date', YESTERDAY);
    const plan = jest.fn();

    const result = await runAppOpenCatchUp(db, { now: todayAt(12), plan });
    expect(result.stalePendingCleared).toBe(true);
    expect(result.retriedPlan).toBeNull();
    expect(result.revealNowDate).toBeNull();
    expect(new SettingsRepo(db).get('reveal_pending_date')).toBeUndefined();
    expect(plan).not.toHaveBeenCalled();
  });

  it('retries planning today after a failed close-day plan and reveals it now', async () => {
    const db = readyDb({ activeDay: false });
    const days = new DaysRepo(db);
    days.ensure(YESTERDAY);
    days.markClosed(YESTERDAY, { state: 'closed', closedAt: todayAt(0).getTime() });
    const plan = plannerThatWrites();

    const result = await runAppOpenCatchUp(db, { now: todayAt(12), plan });
    expect(result.retriedPlan?.status).toBe('submitted');
    expect(result.revealNowDate).toBe(TODAY);
    expect(result.stalePendingCleared).toBe(false);
    expect(plan).toHaveBeenCalledWith(db, [TODAY], todayAt(12));
    expect(new PlansRepo(db).activeForDate(TODAY)).toBeTruthy();
    expect(new SettingsRepo(db).get('reveal_pending_date')).toBeUndefined();
  });

  it('keeps a failed catch-up retry visible instead of pretending a plan exists', async () => {
    const db = readyDb({ activeDay: false });
    const days = new DaysRepo(db);
    days.ensure(YESTERDAY);
    days.markClosed(YESTERDAY, { state: 'closed', closedAt: todayAt(0).getTime() });
    const plan = jest.fn(
      async (): Promise<EnsurePlanResult> => ({ status: 'failed', planId: null, error: 'boom' }),
    );

    const result = await runAppOpenCatchUp(db, { now: todayAt(12), plan });
    expect(result.retriedPlan?.status).toBe('failed');
    expect(result.revealNowDate).toBeNull();
    expect(new PlansRepo(db).activeForDate(TODAY)).toBeUndefined();
  });

  it('leaves a locked catch-up retry without a plan unrevealed and not pending', async () => {
    const db = readyDb({ activeDay: false });
    const days = new DaysRepo(db);
    days.ensure(YESTERDAY);
    days.markClosed(YESTERDAY, { state: 'closed', closedAt: todayAt(0).getTime() });
    const plan = jest.fn(
      async (): Promise<EnsurePlanResult> => ({ status: 'already_running', planId: null }),
    );

    const result = await runAppOpenCatchUp(db, { now: todayAt(12), plan });
    expect(result.retriedPlan?.status).toBe('already_running');
    expect(result.revealNowDate).toBeNull();
    expect(new SettingsRepo(db).get('reveal_pending_date')).toBeUndefined();
  });

  it('retries a missing plan for today and reveals it immediately', async () => {
    const db = freshTestDb();
    new SettingsRepo(db).set('reveal_pending_date', TODAY);
    const plan = plannerThatWrites();

    const result = await runAppOpenCatchUp(db, { now: todayAt(12), plan });
    expect(result.retriedPlan?.status).toBe('submitted');
    expect(result.revealNowDate).toBe(TODAY);
    expect(plan).toHaveBeenCalledWith(db, [TODAY], todayAt(12));
  });

  it('keeps tomorrow pending after planning it ahead of the morning reveal', async () => {
    const db = freshTestDb();
    new SettingsRepo(db).set('reveal_pending_date', TOMORROW);
    const plan = plannerThatWrites();

    const result = await runAppOpenCatchUp(db, { now: todayAt(12), plan });
    expect(result.retriedPlan?.status).toBe('submitted');
    expect(result.revealNowDate).toBeNull();
    expect(plan).toHaveBeenCalledWith(db, [TOMORROW], todayAt(12));
    expect(new SettingsRepo(db).get('reveal_pending_date')).toBe(TOMORROW);
  });

  it('flags a due auto-run that did not execute and leaves the day open', async () => {
    const db = readyDb();
    const plan = jest.fn();

    const due = await runAppOpenCatchUp(db, { now: todayAt(22), plan });
    expect(due.dueCompleteDayDate).toBe(TODAY);
    expect(plan).not.toHaveBeenCalled();
    expect(new DaysRepo(db).getByDate(TODAY)?.state).toBe('active');

    const early = await runAppOpenCatchUp(db, { now: todayAt(20), plan });
    expect(early.dueCompleteDayDate).toBeNull();

    const disabled = await runAppOpenCatchUp(readyDb({ autoRun: false }), {
      now: todayAt(22),
      plan,
    });
    expect(disabled.dueCompleteDayDate).toBeNull();
  });
});

describe('foreground catch-up navigation', () => {
  it('pushes a needed route once and skips a duplicate for the screen already open', () => {
    expect(
      catchUpNavigation({ revealNowDate: TODAY, dueCompleteDayDate: null }, '/(tabs)'),
    ).toEqual({ pathname: '/plan-reveal', params: { date: TODAY } });
    expect(
      catchUpNavigation({ revealNowDate: TODAY, dueCompleteDayDate: null }, '/plan-reveal'),
    ).toBeNull();
    expect(
      catchUpNavigation({ revealNowDate: null, dueCompleteDayDate: TODAY }, '/(tabs)'),
    ).toEqual({ pathname: '/complete-day', params: { date: TODAY } });
    expect(
      catchUpNavigation({ revealNowDate: null, dueCompleteDayDate: TODAY }, '/complete-day'),
    ).toBeNull();
    expect(catchUpNavigation({ revealNowDate: null, dueCompleteDayDate: null }, '/(tabs)')).toBeNull();
  });
});

describe('nightly run lock check', () => {
  it('reclaims a stale running row but respects a fresh one', () => {
    const db = freshTestDb();
    const now = todayAt(22).getTime();
    db.run(
      `INSERT INTO ai_runs (id, kind, started_at, model, tokens_in, tokens_out, status)
       VALUES ('run-stale', 'nightly', ?, NULL, 0, 0, 'running')`,
      [now - 31 * 60_000],
    );
    expect(isRunLocked(db, 'nightly', now)).toBe(false);
    expect(
      db.first<{ status: string }>("SELECT status FROM ai_runs WHERE id = 'run-stale'")?.status,
    ).toBe('failed');

    db.run(
      `INSERT INTO ai_runs (id, kind, started_at, model, tokens_in, tokens_out, status)
       VALUES ('run-fresh', 'nightly', ?, NULL, 0, 0, 'running')`,
      [now - 60_000],
    );
    expect(isRunLocked(db, 'nightly', now)).toBe(true);
  });
});
