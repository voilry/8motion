/**
 * Day state machine (agent.md 9.1).
 *
 *   planned ──open──▶ active ──close──▶ closed
 *     │               │
 *     │               └──auto_close──▶ auto_closed
 *     └──miss──▶ missed
 *
 * Rules:
 * - Only days never opened become `missed`. Days opened but never completed
 *   wait for the user: the last opened day is closed by the user's own
 *   Complete Day (possibly with zero quests, which still counts as showing up).
 * - completed/auto_closed/missed are terminal.
 * - Penalties for missed days are NOT applied here; see economy/penalties.
 */
import type { DayState, LocalDate } from '../types';
import { addLocalDays, compareLocalDate, localDaysBetween } from '../clock';

export type DayEventType = 'open' | 'close' | 'auto_close' | 'miss';

export class IllegalTransition extends Error {
  constructor(
    public readonly from: DayState,
    public readonly event: DayEventType,
  ) {
    super(`Illegal day transition: ${from} + ${event}`);
    this.name = 'IllegalTransition';
  }
}

const TRANSITIONS: Readonly<Record<DayState, Partial<Record<DayEventType, DayState>>>> = {
  planned: { open: 'active', miss: 'missed' },
  active: { close: 'closed', auto_close: 'auto_closed' },
  closed: {},
  auto_closed: {},
  missed: {},
};

export function transitionDay(state: DayState, event: DayEventType): DayState {
  const next = TRANSITIONS[state][event];
  if (!next) throw new IllegalTransition(state, event);
  return next;
}

export function canTransitionDay(state: DayState, event: DayEventType): boolean {
  return TRANSITIONS[state][event] !== undefined;
}

export interface MissedDaysResult {
  /** Fully unopened days between the last opened day and today (exclusive of both). */
  missedDates: LocalDate[];
  /** Days the AI may treat as unaccounted-for beyond `missedDates` (none right now). */
  anomaly?: 'clock_moved_backwards';
}

/**
 * Which days count as missed when the app is opened on `today`.
 *
 * `lastOpened` is the last day the app was opened (null for a fresh install).
 * The days strictly between `lastOpened` and `today` were never opened and are
 * missed. `today` itself is never missed (it is being opened right now), and
 * `lastOpened` is never auto-missed — it awaits the user's Complete Day.
 */
export function reconcileMissedDays(
  lastOpened: LocalDate | null,
  today: LocalDate,
): MissedDaysResult {
  if (!lastOpened) return { missedDates: [] };
  const cmp = compareLocalDate(lastOpened, today);
  if (cmp === 0) return { missedDates: [] };
  if (cmp > 0) return { missedDates: [], anomaly: 'clock_moved_backwards' };

  const gap = localDaysBetween(lastOpened, today); // today - lastOpened, >= 1
  const missedDates: LocalDate[] = [];
  for (let i = 1; i < gap; i++) {
    missedDates.push(addLocalDays(lastOpened, i));
  }
  return { missedDates };
}
