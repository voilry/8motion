/**
 * system-eyes — typed facade for the native eyes/watcher module.
 *
 * Every call degrades gracefully when the native module is missing (JS-only
 * environments such as jest): reads report "unavailable", writes are no-ops.
 * Nothing here grants permissions on its own; settings screens own those flows.
 */
import { requireNativeModule } from 'expo-modules-core';

export interface UsageDigest {
  screenMinutes: number;
  unlocks: number;
  byCategory: Record<string, number>;
}

export interface BudgetMirrorSnapshot {
  /** Local app-day YYYY-MM-DD the counters apply to. */
  date: string;
  interruptsFired: number;
  capPerDay: number;
  /** Epoch ms; cooldown applies while now < cooldownUntilMs. */
  cooldownUntilMs: number;
  /** HH:mm wall clock, quiet window may span midnight. */
  quietStart: string;
  quietEnd: string;
  /** Overrides suspend all interrupts while active. */
  overrideActive: boolean;
  /** Extra slots granted for the day (e.g. by the cooldown-lift consumable). */
  extraBudget: number;
  /** Local wall-clock hour at which the app day rolls over. */
  dayBoundaryHour: number;
}

const stub = {
  getModuleVersion: () => 0,
  hasUsageAccess: async (): Promise<boolean> => false,
  openUsageAccessSettings: (): void => undefined,
  getTodayUsageDigest: async (): Promise<UsageDigest | null> => null,
  getUsageMinutes: async (
    _windowMinutes: number,
    _categories: string[],
  ): Promise<Record<string, number>> => ({}),
  syncRules: (_json: string): number => 0,
  syncBudgetMirror: (_json: string): void => undefined,
  getBudgetMirror: (): string | null => null,
  drainEvents: (): string => '',
  /** Acknowledge a reconciled drain; unacknowledged data replays on next open. */
  ackEvents: (): void => undefined,
  /** Absolute path of the events file, for diagnostics only. */
  eventsFilePath: (): string => '',
  syncCategoryOverrides: (_json: string): void => undefined,
  syncInterruptCandidates: (_json: string): void => undefined,
  setOverlayEnabled: (_enabled: boolean): void => undefined,
  setWatcherEnabled: (_enabled: boolean): void => undefined,
  startWatcher: (): void => undefined,
  stopWatcher: (): void => undefined,
  showInterrupt: (_payloadJson: string): void => undefined,
  canUseFullScreenIntent: async (): Promise<boolean> => false,
  openFullScreenIntentSettings: (): void => undefined,
  canDrawOverlays: async (): Promise<boolean> => false,
  openOverlaySettings: (): void => undefined,
  isIgnoringBatteryOptimizations: async (): Promise<boolean> => false,
  openBatteryOptimizationSettings: (): void => undefined,
  canScheduleExactAlarms: async (): Promise<boolean> => false,
  openExactAlarmSettings: (): void => undefined,
  openAutoStartSettings: (): boolean => false,
};

export type SystemEyesModule = typeof stub;

function loadNative(): SystemEyesModule {
  try {
    return requireNativeModule<SystemEyesModule>('SystemEyes');
  } catch {
    return stub;
  }
}

export const SystemEyes = loadNative();

/** Typed helper over the raw bridge; malformed native state fails closed. */
export function parseBudgetMirror(raw: string | null): BudgetMirrorSnapshot | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<BudgetMirrorSnapshot>;
    if (
      typeof parsed.date !== 'string' ||
      typeof parsed.interruptsFired !== 'number' ||
      typeof parsed.capPerDay !== 'number' ||
      typeof parsed.cooldownUntilMs !== 'number' ||
      typeof parsed.quietStart !== 'string' ||
      typeof parsed.quietEnd !== 'string' ||
      typeof parsed.overrideActive !== 'boolean' ||
      typeof parsed.extraBudget !== 'number' ||
      typeof parsed.dayBoundaryHour !== 'number'
    ) {
      return null;
    }
    return parsed as BudgetMirrorSnapshot;
  } catch {
    return null;
  }
}

export interface NativeWatchRule {
  id: string;
  source: 'sealed' | 'rule';
  refId: string;
  kind: 'scroll_minutes_gte';
  params: { minutes: number; windowMin: number; categories: string[] };
  /** Compound conditions stay with JS rather than firing on a partial match. */
  nativeEligible: boolean;
  window: { start: string; end: string } | null;
}
