/**
 * Live opt-in collectors for the nightly day digest. The toggle checks happen
 * before any native/Health call: off means no read, no cache write, no text.
 */
import type { SqlDatabase } from '../data/db/driver';
import { SettingsRepo } from '../data/repositories/settings';
import { buildSignalDigest, type HealthSignal, type UsageSignal } from '../ai/digest';
import { appDayFor } from './appSettings';
import { getWatchBridge } from './nativeWatch';
import { getCachedDaySummary, type HealthClient } from './healthConnect';

export async function collectDigestSignals(
  db: SqlDatabase,
  now: Date = new Date(),
  healthClient?: HealthClient,
): Promise<string | null> {
  const settings = new SettingsRepo(db);
  const usageOptedIn = settings.get<boolean>('usage_signals') === true;
  const healthOptedIn = settings.get<boolean>('health_signals') === true;
  if (!usageOptedIn && !healthOptedIn) return null;

  let usage: UsageSignal[] | null = null;
  if (usageOptedIn) {
    try {
      const bridge = getWatchBridge();
      if (bridge.getModuleVersion() > 0 && (await bridge.hasUsageAccess())) {
        const digest = await bridge.getTodayUsageDigest();
        if (digest?.byCategory) {
          usage = Object.entries(digest.byCategory).map(([category, minutes]) => ({
            category,
            minutes: typeof minutes === 'number' && Number.isFinite(minutes) ? minutes : 0,
          }));
        }
      }
    } catch {
      usage = null;
    }
  }

  let health: HealthSignal | null = null;
  if (healthOptedIn) {
    try {
      const result = await getCachedDaySummary(
        db,
        appDayFor(db, now),
        now.getTime(),
        healthClient,
      );
      if (result.status === 'available') {
        health = {
          steps: result.summary.steps,
          sleepMinutes: result.summary.sleepMinutes,
          workouts: result.summary.workouts,
        };
      }
    } catch {
      health = null;
    }
  }

  return buildSignalDigest({ usage, usageOptedIn, health, healthOptedIn });
}
