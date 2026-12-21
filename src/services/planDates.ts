/**
 * Pure date rules shared by planning, Complete Day and auto-run.
 *
 * Kept free of app/native imports so Node tests and the background worker can
 * use the close→plan date rule without loading Expo file or model modules.
 */
import { addLocalDays, compareLocalDate } from '../engine/clock';

/**
 * Closing today plans tomorrow. Closing a stale day after a gap must plan the
 * current day instead — the stale day's following date has already passed.
 */
export function planDateAfterClose(closedDate: string, today: string): string {
  return compareLocalDate(closedDate, today) < 0 ? today : addLocalDays(closedDate, 1);
}
