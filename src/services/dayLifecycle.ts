/**
 * Day lifecycle service (agent.md T5.11): runs once at app open, before the UI
 * renders a single frame.
 *
 *   1. Detect days the user vanished for and apply missed-day consequences
 *      (one atomic transaction for the whole gap).
 *   2. Ensure today's day row exists and is 'active' (first open activates it).
 *   3. Stamp progress.lastOpenedDate so tomorrow's gap detection is correct.
 *
 * Penalties only apply to days with no acceptable end state (closed,
 * auto_closed, or already-missed). Overrides (sick/travel/…) suspend the
 * cut but the days are still recorded as missed.
 */
import type { SqlDatabase } from '../data/db/driver';
import { ProgressRepo } from '../data/repositories/progress';
import { DaysRepo } from '../data/repositories/days';
import { PlansRepo } from '../data/repositories/plans';
import { LedgerRepo } from '../data/repositories/ledger';
import { applyMissedDaysTransaction } from '../data/transactions';
import { applyMissedDays } from '../engine/economy/penalties';
import { rankForLevel } from '../engine/economy/progression';
import { appDayOf, addLocalDays, compareLocalDate, DEFAULT_BOUNDARY_HOUR } from '../engine/clock';
import { logger } from './logger';
import { activeOverride } from './overrides';
import { restDays } from './market';

export interface PenaltySummary {
  xpLost: number;
  goldLost: number;
  days: number;
  shieldsUsed: number;
  streakForfeited: boolean;
  rankDropped: boolean;
}

export interface ReconcileResult {
  today: string;
  /** Days this call transitioned to missed (and penalized). */
  newlyMissed: string[];
  /** True when any penalty was applied (surfaces the return flow). */
  penaltyApplied: boolean;
  /** The amounts that were actually cut, for the Return screen. */
  penalty: PenaltySummary | null;
  planIdForToday: string | null;
  /** True when today had no day row and one was created. */
  todayCreated: boolean;
  /**
   * A previously opened day that is still 'active' — the user never closed it.
   * It is never auto-closed; the Return flow routes it to Complete Day.
   */
  pendingCloseDate: string | null;
}

const CLOSED_STATES = new Set(['closed', 'auto_closed', 'missed']);

export function reconcileOnOpen(
  db: SqlDatabase,
  now: Date = new Date(),
  boundaryHour: number = DEFAULT_BOUNDARY_HOUR,
): ReconcileResult {
  const today = appDayOf(now, boundaryHour);
  const days = new DaysRepo(db);
  const progress = new ProgressRepo(db);

  const p = progress.get();
  const lastOpened = p.lastOpenedDate;

  // --- 1. Gap detection -------------------------------------------------
  const restDates = new Set(restDays(db));
  const gapDates: string[] = [];
  if (lastOpened && compareLocalDate(lastOpened, today) < 0) {
    let cursor = addLocalDays(lastOpened, 1);
    while (compareLocalDate(cursor, today) < 0) {
      const row = days.getByDate(cursor);
      // A day covered by a used rest pass counts as rest, never as missed.
      if ((!row || !CLOSED_STATES.has(row.state)) && !restDates.has(cursor)) {
        gapDates.push(cursor);
      }
      cursor = addLocalDays(cursor, 1);
    }
  }

  const overrideActive = activeOverride(db, now) !== null;

  let newlyMissed: string[] = [];
  let penaltyApplied = false;
  let penalty: PenaltySummary | null = null;
  if (gapDates.length > 0) {
    const gold = new LedgerRepo(db).balance('gold');
    const result = applyMissedDays({
      mode: p.mode,
      missedDays: gapDates.length,
      level: p.level,
      xpIntoLevel: p.xpIntoLevel,
      totalBankedXp: p.totalBankedXp,
      gold,
      shields: p.shields,
      overrideActive,
      weeklyAppliedRatio: p.weeklyPenaltyRatio,
      rankDroppedThisWeek: false,
    });
    applyMissedDaysTransaction(db, {
      localDates: gapDates,
      xpLost: result.xpLost,
      goldLost: result.goldLost,
      at: now.getTime(),
      progressPatch: {
        xpIntoLevel: result.xpIntoLevel,
        totalBankedXp: result.totalBankedXp,
        level: result.level,
        rank: rankForLevel(result.level),
        streak: result.streakForfeited ? 0 : p.streak,
        bestStreak: p.bestStreak,
        shields: result.shieldsLeft,
        weeklyPenaltyRatio: result.weeklyAppliedRatio,
      },
    });
    newlyMissed = gapDates;
    penaltyApplied =
      !overrideActive && (result.xpLost > 0 || result.goldLost > 0 || result.penalisedDays > 0);
    penalty = {
      xpLost: result.xpLost,
      goldLost: result.goldLost,
      days: result.penalisedDays,
      shieldsUsed: result.shieldsUsed,
      streakForfeited: result.streakForfeited,
      rankDropped: result.rankDropped,
    };
    logger.warn('lifecycle', 'missed days reconciled', {
      days: gapDates.length,
      xpLost: result.xpLost,
      goldLost: result.goldLost,
      override: overrideActive,
    });
  }

  // --- 1b. A previously opened day that was never closed ----------------
  const pending = db.first<{ local_date: string }>(
    `SELECT local_date FROM days WHERE state = 'active' AND local_date < ? ORDER BY local_date DESC LIMIT 1`,
    [today],
  );

  // --- 2. Today's row + activation ---------------------------------------
  const existing = days.getByDate(today);
  const hadRow = !!existing;
  days.markOpened(today, now.getTime());

  // --- 3. Link today's plan, if one exists --------------------------------
  const plan = new PlansRepo(db).activeForDate(today);
  if (plan && existing && !existing.plan_id) {
    db.run('UPDATE days SET plan_id = ? WHERE local_date = ?', [plan.id, today]);
  }

  // --- 4. lastOpenedDate ---------------------------------------------------
  progress.patch({ lastOpenedDate: today });

  return {
    today,
    newlyMissed,
    penaltyApplied,
    penalty,
    planIdForToday: plan?.id ?? null,
    todayCreated: !hadRow,
    pendingCloseDate: pending?.local_date ?? null,
  };
}
