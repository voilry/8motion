/**
 * Boot hydration: load every persistent slice into the stores.
 *
 * Repos are synchronous (SQLite on device), so this is a plain function.
 * Called once at app start before the first frame renders.
 */
import type { SqlDatabase } from '../data/db/driver';
import { SettingsRepo } from '../data/repositories/settings';
import { ProgressRepo } from '../data/repositories/progress';
import { LedgerRepo } from '../data/repositories/ledger';
import { DaysRepo } from '../data/repositories/days';
import { PlansRepo } from '../data/repositories/plans';
import { appDayOf, DEFAULT_BOUNDARY_HOUR } from '../engine/clock';
import { parsePlan } from '../engine/plan/schema';
import { logger } from '../services/logger';
import { useSettingsStore } from './settingsStore';
import { useProgressStore } from './progressStore';
import { useWalletStore } from './walletStore';
import { useDayStore } from './dayStore';
import { usePlanStore } from './planStore';
import { setHapticsEnabled, setSoundEnabled } from '@/ui/feedbackPreferences';

export interface HydrationSummary {
  today: string;
  settingsKeys: number;
  dayState: string | null;
  planId: string | null;
  planParsed: boolean;
}

export function hydrateFromDatabase(db: SqlDatabase, now: Date = new Date()): HydrationSummary {
  // Settings first: they carry the day boundary used for "today".
  const settingsRows = new SettingsRepo(db).all();
  const settings = Object.fromEntries(settingsRows.map((r) => [r.key, r.value]));
  useSettingsStore.getState().setAll(settings);
  setHapticsEnabled(settings['haptics'] !== false);
  setSoundEnabled(settings['sound'] === true);

  const boundaryRaw = settings['day_boundary'];
  const boundaryHour =
    typeof boundaryRaw === 'number' && boundaryRaw >= 0 && boundaryRaw <= 23
      ? boundaryRaw
      : DEFAULT_BOUNDARY_HOUR;
  const today = appDayOf(now, boundaryHour);

  const progress = new ProgressRepo(db).get();
  useProgressStore.getState().setProgress(progress);

  const balances = new LedgerRepo(db).balances();
  useWalletStore.getState().setBalances(balances);

  const dayRow = new DaysRepo(db).getByDate(today);
  useDayStore.getState().setDay(today, dayRow ?? null);

  let planId: string | null = null;
  let planParsed = false;
  const active = new PlansRepo(db).activeForDate(today);
  if (active) {
    try {
      const parsed = parsePlan(JSON.parse(active.planJson));
      if (!parsed.success) {
        throw new Error(parsed.issues.map((i) => `${i.path}: ${i.message}`).join('; '));
      }
      usePlanStore.getState().setPlan({ planId: active.id, plan: parsed.plan, status: 'active' });
      planId = active.id;
      planParsed = true;
    } catch (err) {
      // Never crash boot on a corrupt row; the app shows the no-plan state.
      logger.error('boot', 'active plan failed to parse', {
        planId: active.id,
        error: err instanceof Error ? err.message : String(err),
      });
      usePlanStore.getState().setPlan(null);
    }
  } else {
    usePlanStore.getState().setPlan(null);
  }

  return {
    today,
    settingsKeys: settingsRows.length,
    dayState: dayRow?.state ?? null,
    planId,
    planParsed,
  };
}

/** Test helper: reset every store to its pristine state. */
export function resetAllStores(): void {
  useSettingsStore.getState().reset();
  useProgressStore.getState().reset();
  useWalletStore.getState().reset();
  useDayStore.getState().reset();
  usePlanStore.getState().reset();
}
