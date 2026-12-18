/**
 * Interrupt delivery budget (plan.md 14.3, T7.5 cooldown_lift).
 *
 * Interrupt sealed events share a per-day cap and a cooldown after each
 * firing, persisted in settings so it survives restarts. A cooldown lift
 * clears the cooldown and adds one extra interrupt slot for the day — a
 * real, bounded effect, never a way to farm interrupts indefinitely.
 */
import type { SqlDatabase } from '../data/db/driver';
import { SettingsRepo } from '../data/repositories/settings';
import { BUDGETS, MARKET } from '../engine/constants';
import { appDayFor } from './appSettings';

const KEY = 'interrupt_state';

export interface InterruptState {
  date: string;
  firedCount: number;
  cooldownUntil: number;
  extraBudget: number;
}

function read(db: SqlDatabase, now: Date): InterruptState {
  const today = appDayFor(db, now);
  const stored = new SettingsRepo(db).get<InterruptState>(KEY);
  if (!stored || stored.date !== today) {
    return { date: today, firedCount: 0, cooldownUntil: 0, extraBudget: 0 };
  }
  return stored;
}

function write(db: SqlDatabase, state: InterruptState): void {
  new SettingsRepo(db).set(KEY, state);
}

export function interruptStatus(db: SqlDatabase, now: Date = new Date()): InterruptState {
  return read(db, now);
}

export function canFireInterrupt(db: SqlDatabase, now: Date = new Date()): boolean {
  const state = read(db, now);
  if (state.cooldownUntil > now.getTime()) return false;
  return state.firedCount < BUDGETS.interruptsPerDay + state.extraBudget;
}

export function recordInterruptFired(db: SqlDatabase, now: Date = new Date()): void {
  const state = read(db, now);
  state.firedCount += 1;
  state.cooldownUntil = now.getTime() + MARKET.interruptCooldownOnFireMin * 60_000;
  write(db, state);
}

/** Accepted interrupts cool down for 45m; declined interrupts for 90m. */
export function recordInterruptOutcome(
  db: SqlDatabase,
  accepted: boolean,
  now: Date = new Date(),
): InterruptState {
  const state = read(db, now);
  const minutes = accepted
    ? BUDGETS.interruptCooldownAfterAcceptMin
    : BUDGETS.interruptCooldownAfterDeclineMin;
  state.cooldownUntil = now.getTime() + minutes * 60_000;
  write(db, state);
  return state;
}

/** The market effect: cooldown cleared, one extra interrupt allowed today. */
export function liftInterruptCooldown(db: SqlDatabase, now: Date = new Date()): InterruptState {
  const state = read(db, now);
  state.cooldownUntil = 0;
  state.extraBudget += 1;
  write(db, state);
  return state;
}
