/**
 * "Plan my day" for days with no plan (fresh installs, long absences).
 * Runs the same nightly orchestrator the 21:30 job uses, but targeting
 * today. On any failure the orchestrator falls back to the deterministic
 * fallback plan, so this almost always yields a usable plan.
 */
import type { SqlDatabase } from '../data/db/driver';
import { PlansRepo } from '../data/repositories/plans';
import { runNightlyPlan } from '../ai/nightly';
import { addLocalDays, compareLocalDate } from '../engine/clock';
import { configuredProvider } from './provider';
import { createExpoMemoryFs } from './memoryFs';
import { nativeIntelligence } from '../intelligence/runtime';

export interface EnsurePlanResult {
  status: 'already_planned' | 'submitted' | 'fallback' | 'failed' | 'already_running';
  planId: string | null;
  error?: string;
}

/**
 * Closing today plans tomorrow. Closing a stale day after a gap must plan the
 * current day instead — the stale day's following date has already passed.
 */
export function planDateAfterClose(closedDate: string, today: string): string {
  return compareLocalDate(closedDate, today) < 0 ? today : addLocalDays(closedDate, 1);
}

export async function ensureTodayPlan(
  db: SqlDatabase,
  date: string,
  now: Date = new Date(),
): Promise<EnsurePlanResult> {
  const existing = activePlanId(db, date);
  if (existing) return { status: 'already_planned', planId: existing };
  return generatePlan(db, [date], now);
}

/** Kick the planner for a specific date list (e.g. tomorrow after close). */
export async function generatePlan(
  db: SqlDatabase,
  dates: string[],
  now: Date = new Date(),
): Promise<EnsurePlanResult> {
  const missing = missingPlanDates(db, dates);
  if (missing.length === 0) {
    return {
      status: 'already_planned',
      planId: dates.length > 0 ? activePlanId(db, dates[0]!) : null,
    };
  }
  if (missing.length !== dates.length) dates = missing;
  const provider = await configuredProvider(db);
  const fs = createExpoMemoryFs();
  const result = await runNightlyPlan({
    db,
    provider: provider.client,
    fs,
    intelligence: nativeIntelligence(db, fs),
    now,
    forDates: dates,
  });
  const planId = result.planId ?? activePlanId(db, dates[0]!);
  return {
    status: result.status === 'failed' ? 'failed' : result.status,
    planId: planId ?? null,
    error: result.error,
  };
}

function activePlanId(db: SqlDatabase, date: string): string | null {
  return new PlansRepo(db).activeForDate(date)?.id ?? null;
}

function missingPlanDates(db: SqlDatabase, dates: string[]): string[] {
  return dates.filter((date) => activePlanId(db, date) === null);
}
