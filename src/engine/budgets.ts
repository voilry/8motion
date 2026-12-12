/**
 * Per-day budgets and cooldowns (agent.md 11.7).
 *
 * Resets at the app-day boundary (caller rolls `day` over). Quiet hours
 * block interrupts, nudges and mid-day wakes — not in-app question cards.
 * Interrupt cooldown: 90 minutes after a decline, 45 after an accept.
 * The same limits are mirrored in the native watcher (Phase 8) so budgets
 * hold even when JS is dead.
 */
import { BUDGETS } from './constants';
import { isQuietHours } from './clock';
import type { LocalDate, LocalTime } from './types';

export type BudgetKind = 'interrupt' | 'nudge' | 'question_card' | 'midday_wake';

export const DAILY_CAPS: Record<BudgetKind, number> = {
  interrupt: BUDGETS.interruptsPerDay,
  nudge: BUDGETS.nudgesPerDay,
  question_card: BUDGETS.questionCardsPerDay,
  midday_wake: BUDGETS.midDayWakesPerDay,
};

export interface BudgetLedger {
  day: LocalDate;
  used: Record<BudgetKind, number>;
  /** Interrupt cooldown expiry (epoch ms). */
  interruptCooldownUntil: number | null;
  interruptLastOutcome: 'accept' | 'decline' | null;
}

export function freshBudget(day: LocalDate): BudgetLedger {
  return {
    day,
    used: { interrupt: 0, nudge: 0, question_card: 0, midday_wake: 0 },
    interruptCooldownUntil: null,
    interruptLastOutcome: null,
  };
}

/** Reset counters when the app day rolls over. */
export function rolloverIfNewDay(ledger: BudgetLedger, today: LocalDate): BudgetLedger {
  return ledger.day === today ? ledger : freshBudget(today);
}

export interface SpendOptions {
  now: Date;
  quiet?: { start: LocalTime; end: LocalTime };
}

export type SpendVerdict =
  | { allowed: true }
  | { allowed: false; reason: 'quiet_hours' | 'cap_reached' | 'cooldown' };

const QUIET_BLOCKED: BudgetKind[] = ['interrupt', 'nudge', 'midday_wake'];

export function canSpend(ledger: BudgetLedger, kind: BudgetKind, opts: SpendOptions): SpendVerdict {
  if (opts.quiet && QUIET_BLOCKED.includes(kind)) {
    if (isQuietHours(opts.now, opts.quiet.start, opts.quiet.end)) {
      return { allowed: false, reason: 'quiet_hours' };
    }
  }
  if (ledger.used[kind] >= DAILY_CAPS[kind]) {
    return { allowed: false, reason: 'cap_reached' };
  }
  if (kind === 'interrupt' && ledger.interruptCooldownUntil && opts.now.getTime() < ledger.interruptCooldownUntil) {
    return { allowed: false, reason: 'cooldown' };
  }
  return { allowed: true };
}

export function spend(ledger: BudgetLedger, kind: BudgetKind): BudgetLedger {
  return { ...ledger, used: { ...ledger.used, [kind]: ledger.used[kind] + 1 } };
}

export function recordInterruptOutcome(
  ledger: BudgetLedger,
  outcome: 'accept' | 'decline',
  now: Date,
): BudgetLedger {
  const cooldownMs =
    outcome === 'decline'
      ? BUDGETS.interruptCooldownAfterDeclineMin * 60_000
      : BUDGETS.interruptCooldownAfterAcceptMin * 60_000;
  return {
    ...ledger,
    interruptCooldownUntil: now.getTime() + cooldownMs,
    interruptLastOutcome: outcome,
  };
}

export function remaining(ledger: BudgetLedger, kind: BudgetKind): number {
  return Math.max(0, DAILY_CAPS[kind] - ledger.used[kind]);
}
