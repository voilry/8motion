/**
 * Day-scoped consumable effects (T7.5). Currently the xp boost: a used
 * boost multiplies that date's quest xp at Complete Day and is consumed
 * by the close, so it can never pay twice.
 */
import type { SqlDatabase } from '../data/db/driver';
import { SettingsRepo } from '../data/repositories/settings';

const KEY = 'xp_boosts';

export function xpBoostForDate(db: SqlDatabase, date: string): number {
  const all = new SettingsRepo(db).get<Record<string, number>>(KEY) ?? {};
  return all[date] ?? 1;
}

/** Remove the boost for a closed date; returns the multiplier that applied. */
export function consumeXpBoost(db: SqlDatabase, date: string): number {
  const settings = new SettingsRepo(db);
  const all = settings.get<Record<string, number>>(KEY) ?? {};
  const boost = all[date] ?? 1;
  if (all[date] != null) {
    const { [date]: _used, ...rest } = all;
    settings.set(KEY, rest);
  }
  return boost;
}
