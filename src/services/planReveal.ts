/**
 * Reveal timing after a day closes (agent.md 15.4, D-009).
 *
 * Planning runs as soon as a day closes. In morning mode the new plan stays
 * pending until its morning reveal time; in immediate mode it is revealed
 * right away. Auto-run and app-open catch-up share this exact rule.
 */
import type { SqlDatabase } from '../data/db/driver';
import { SettingsRepo } from '../data/repositories/settings';
import type { LocalDate } from '../engine/types';

export type RevealMode = 'morning' | 'immediate';

export const REVEAL_PENDING_KEY = 'reveal_pending_date';

export function readRevealMode(db: SqlDatabase): RevealMode {
  return new SettingsRepo(db).get<string>('reveal_mode') === 'immediate' ? 'immediate' : 'morning';
}

export interface RevealSettlement {
  revealDate: LocalDate;
  revealNow: boolean;
  pendingDate: LocalDate | null;
}

export function planningSucceeded(status: string, planId?: string | null): boolean {
  if (planId === null) return false;
  return status === 'submitted' || status === 'fallback' || status === 'already_planned';
}

/** Persist whether a successfully planned day waits for the morning reveal. */
export function settlePlanReveal(
  db: SqlDatabase,
  revealDate: LocalDate,
  today: LocalDate,
  planningStatus: string,
  planId?: string | null,
): RevealSettlement {
  const settings = new SettingsRepo(db);
  if (!planningSucceeded(planningStatus, planId)) {
    return { revealDate, revealNow: false, pendingDate: null };
  }
  const revealNow = readRevealMode(db) === 'immediate' || revealDate <= today;
  if (revealNow) {
    settings.delete(REVEAL_PENDING_KEY);
    return { revealDate, revealNow, pendingDate: null };
  }
  settings.set(REVEAL_PENDING_KEY, revealDate);
  return { revealDate, revealNow, pendingDate: revealDate };
}

export function clearPendingReveal(db: SqlDatabase): void {
  new SettingsRepo(db).delete(REVEAL_PENDING_KEY);
}
