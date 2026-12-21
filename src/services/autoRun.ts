/**
 * Auto-run worker and app-open catch-up (agent.md 15.3, T10.3/T10.4).
 *
 * Auto-run is best effort: WorkManager decides when the background task runs.
 * The worker closes an active day as `auto_closed` through the same payout
 * path as Complete Day, then runs the normal nightly planner and reveal rule.
 * Every condition is checked before touching state; unmet conditions exit
 * harmlessly. The nightly `ai_runs` lock is checked but not acquired here —
 * `runNightlyPlan` takes it itself, avoiding a self-deadlock.
 */
import type { SqlDatabase } from '../data/db/driver';
import { DaysRepo } from '../data/repositories/days';
import { PlansRepo } from '../data/repositories/plans';
import { SettingsRepo } from '../data/repositories/settings';
import { compareLocalDate } from '../engine/clock';
import { isRunLocked } from '../ai/runLock';
import {
  appDayFor,
  readSchedule,
  scheduledPlanDates,
} from './appSettings';
import { closeDayFor, type CloseDayResult } from './closeDay';
import { onboardingStatus } from './onboarding';
import {
  clearPendingReveal,
  planningSucceeded,
  REVEAL_PENDING_KEY,
  settlePlanReveal,
  type RevealSettlement,
} from './planReveal';
import { planDateAfterClose } from './planDates';
import type { EnsurePlanResult } from './planning';
import { logger } from './logger';
import { reconcileNotifications } from './notifications';

export interface AutoRunNetworkState {
  isConnected?: boolean;
  isInternetReachable?: boolean;
}

export interface AutoRunDeps {
  now?: Date;
  network?: () => Promise<AutoRunNetworkState>;
  providerConfigured?: (db: SqlDatabase) => Promise<boolean>;
  plan?: (db: SqlDatabase, dates: string[], now: Date) => Promise<EnsurePlanResult>;
  reconcile?: (db: SqlDatabase, now: Date) => Promise<unknown>;
}

export type AutoRunReason =
  | 'ran'
  | 'onboarding_incomplete'
  | 'disabled'
  | 'not_past_time'
  | 'no_active_day'
  | 'provider_unconfigured'
  | 'offline'
  | 'already_running'
  | 'already_closed';

export interface AutoRunResult {
  ran: boolean;
  reason: AutoRunReason;
  closedDate?: string;
  close?: CloseDayResult;
  plan?: EnsurePlanResult;
  reveal?: RevealSettlement;
}

export interface CatchUpDeps {
  now?: Date;
  plan?: (db: SqlDatabase, dates: string[], now: Date) => Promise<EnsurePlanResult>;
}

export interface CatchUpResult {
  today: string;
  /** A pending reveal older than today was cleared. */
  stalePendingCleared: boolean;
  /** Result of retrying a missing plan after a failed planning run. */
  retriedPlan: EnsurePlanResult | null;
  /** A newly generated plan for today that should be revealed now. */
  revealNowDate: string | null;
  /** Auto-run was due but did not run: offer the normal Complete Day flow. */
  dueCompleteDayDate: string | null;
}

/** Epoch ms for a local date + HH:mm wall time. */
export function localInstant(date: string, time: string): number {
  const [y, m, d] = date.split('-').map(Number);
  const [h, min] = time.split(':').map(Number);
  return new Date(y, m - 1, d, h, min, 0, 0).getTime();
}

function isLocalDateString(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

async function defaultNetwork(): Promise<AutoRunNetworkState> {
  try {
    // Lazy so Node tests never load the native module.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Network = require('expo-network') as typeof import('expo-network');
    const state = await Network.getNetworkStateAsync();
    return { isConnected: state.isConnected, isInternetReachable: state.isInternetReachable };
  } catch {
    return { isConnected: false, isInternetReachable: false };
  }
}

async function defaultProviderConfigured(db: SqlDatabase): Promise<boolean> {
  try {
    // Lazy so Node tests never load native/provider modules at import time.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { configuredProvider } = require('./provider') as typeof import('./provider');
    const configured = await configuredProvider(db);
    // Mock is playable offline and counts as configured; live only when complete.
    return configured.kind === 'live' || !configured.fallbackReason;
  } catch {
    return false;
  }
}

async function defaultPlan(
  db: SqlDatabase,
  dates: string[],
  now: Date,
): Promise<EnsurePlanResult> {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { generatePlan } = require('./planning') as typeof import('./planning');
  return generatePlan(db, dates, now);
}

async function defaultReconcile(db: SqlDatabase, now: Date): Promise<unknown> {
  return reconcileNotifications(db, { now });
}

/** Whether auto-run should close `today` right now (ignoring AI/network checks). */
export function autoRunDueState(
  db: SqlDatabase,
  now: Date = new Date(),
):
  | { due: false; reason: 'onboarding_incomplete' | 'disabled' | 'not_past_time' | 'no_active_day' }
  | { due: true; today: string } {
  if (!onboardingStatus(db).complete) return { due: false, reason: 'onboarding_incomplete' };
  const schedule = readSchedule(db);
  if (!schedule.autoRun) return { due: false, reason: 'disabled' };
  const today = appDayFor(db, now);
  if (now.getTime() < localInstant(today, schedule.completeDayTime)) {
    return { due: false, reason: 'not_past_time' };
  }
  const day = new DaysRepo(db).getByDate(today);
  if (!day || day.state !== 'active') return { due: false, reason: 'no_active_day' };
  return { due: true, today };
}

/** Background task entry point. Exits quickly when any condition is unmet. */
export async function runAutoRun(
  db: SqlDatabase,
  deps: AutoRunDeps = {},
): Promise<AutoRunResult> {
  const now = deps.now ?? new Date();
  const due = autoRunDueState(db, now);
  if (!due.due) return { ran: false, reason: due.reason };
  const today = due.today;

  if (isRunLocked(db, 'nightly', now.getTime())) {
    return { ran: false, reason: 'already_running' };
  }

  const providerConfigured = deps.providerConfigured ?? defaultProviderConfigured;
  if (!(await providerConfigured(db))) {
    return { ran: false, reason: 'provider_unconfigured' };
  }

  const network = deps.network ?? defaultNetwork;
  let online = false;
  try {
    const state = await network();
    online = state.isConnected === true && state.isInternetReachable !== false;
  } catch {
    online = false;
  }
  if (!online) return { ran: false, reason: 'offline' };

  // Close through the single payout path; the transaction is idempotent.
  let close: CloseDayResult;
  try {
    close = closeDayFor(db, today, { autoClosed: true, now: now.getTime() });
  } catch (error) {
    logger.error('auto-run', 'auto close failed', { error: String(error), date: today });
    throw error;
  }
  if (close.alreadyClosed) return { ran: false, reason: 'already_closed' };

  const revealDate = planDateAfterClose(today, today);
  const dates = scheduledPlanDates(db, revealDate);
  const plan = deps.plan ?? defaultPlan;
  let planResult: EnsurePlanResult;
  try {
    planResult = await plan(db, dates, now);
  } catch (error) {
    logger.warn('auto-run', 'post-close planning failed', { error: String(error) });
    planResult = { status: 'failed', planId: null, error: String(error) };
  }
  const reveal = settlePlanReveal(
    db,
    revealDate,
    today,
    planResult.status,
    planResult.planId,
  );

  try {
    await (deps.reconcile ?? defaultReconcile)(db, now);
  } catch (error) {
    logger.warn('auto-run', 'notification reconciliation failed', { error: String(error) });
  }

  return {
    ran: true,
    reason: 'ran',
    closedDate: today,
    close,
    plan: planResult,
    reveal,
  };
}

/**
 * App-open catch-up (T10.4):
 *  - clear a pending reveal whose date has already passed;
 *  - retry planning when the last close produced no plan for the next day;
 *  - flag a due auto-run that never happened so the normal Complete Day flow
 *    can be offered instead of silently closing the day.
 */
export async function runAppOpenCatchUp(
  db: SqlDatabase,
  deps: CatchUpDeps = {},
): Promise<CatchUpResult> {
  const now = deps.now ?? new Date();
  const today = appDayFor(db, now);
  const settings = new SettingsRepo(db);
  const plans = new PlansRepo(db);

  let stalePendingCleared = false;
  const rawPending = settings.get<unknown>(REVEAL_PENDING_KEY);
  let pendingDate = isLocalDateString(rawPending) ? rawPending : null;
  if (pendingDate && compareLocalDate(pendingDate, today) < 0) {
    clearPendingReveal(db);
    pendingDate = null;
    stalePendingCleared = true;
  }

  let target: string | null = null;
  if (pendingDate && !plans.activeForDate(pendingDate)) {
    target = pendingDate;
  } else {
    const closed = db.first<{ local_date: string }>(
      `SELECT local_date FROM days
       WHERE state IN ('closed', 'auto_closed') AND local_date <= ?
       ORDER BY local_date DESC LIMIT 1`,
      [today],
    );
    if (closed) {
      const candidate = planDateAfterClose(closed.local_date, today);
      if (!plans.activeForDate(candidate)) target = candidate;
    }
  }

  let retriedPlan: EnsurePlanResult | null = null;
  let revealNowDate: string | null = null;
  if (target) {
    const plan = deps.plan ?? defaultPlan;
    try {
      retriedPlan = await plan(db, scheduledPlanDates(db, target), now);
    } catch (error) {
      logger.warn('catch-up', 'planning retry failed', { error: String(error), target });
      retriedPlan = { status: 'failed', planId: null, error: String(error) };
    }
    if (planningSucceeded(retriedPlan.status, retriedPlan.planId)) {
      const settlement = settlePlanReveal(
        db,
        target,
        today,
        retriedPlan.status,
        retriedPlan.planId,
      );
      if (settlement.revealNow && compareLocalDate(target, today) <= 0) {
        revealNowDate = target;
      }
    }
  }

  let dueCompleteDayDate: string | null = null;
  if (onboardingStatus(db).complete) {
    const schedule = readSchedule(db);
    if (schedule.autoRun) {
      const dueAt = localInstant(today, schedule.completeDayTime);
      if (now.getTime() >= dueAt) {
        const day = new DaysRepo(db).getByDate(today);
        if (day?.state === 'active') dueCompleteDayDate = today;
      }
    }
  }

  return { today, stalePendingCleared, retriedPlan, revealNowDate, dueCompleteDayDate };
}

export interface CatchUpNavigation {
  pathname: '/plan-reveal' | '/complete-day';
  params: { date: string };
}

/** Foreground catch-up route, skipping a push for the screen already showing. */
export function catchUpNavigation(
  catchUp: Pick<CatchUpResult, 'revealNowDate' | 'dueCompleteDayDate'>,
  currentPathname?: string | null,
): CatchUpNavigation | null {
  if (catchUp.revealNowDate) {
    if (currentPathname === '/plan-reveal') return null;
    return { pathname: '/plan-reveal', params: { date: catchUp.revealNowDate } };
  }
  if (catchUp.dueCompleteDayDate) {
    if (currentPathname === '/complete-day') return null;
    return { pathname: '/complete-day', params: { date: catchUp.dueCompleteDayDate } };
  }
  return null;
}
