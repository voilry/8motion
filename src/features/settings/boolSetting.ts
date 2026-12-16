/**
 * Boolean settings-store helpers. Reads are reactive via the settings
 * store; writes go to the settings table first, then the store, and keep
 * the haptics/sound module holders in sync for the keys they own.
 */
import type { SqlDatabase } from '@/data/db/driver';
import { SettingsRepo } from '@/data/repositories/settings';
import { useSettingsStore } from '@/state/settingsStore';
import { setHapticsEnabled, setSoundEnabled } from '@/ui/feedbackPreferences';

export const SETTING_SOUND = 'sound';
export const SETTING_HAPTICS = 'haptics';
export const SETTING_USAGE_SIGNALS = 'usage_signals';
export const SETTING_HEALTH_SIGNALS = 'health_signals';
export const SETTING_NOTIFICATIONS = 'notifications_enabled';

export function useBoolSetting(key: string, fallback: boolean): boolean {
  return useSettingsStore((s) => {
    const value = s.values[key];
    return typeof value === 'boolean' ? value : fallback;
  });
}

export function setBoolSetting(db: SqlDatabase, key: string, value: boolean): void {
  new SettingsRepo(db).set(key, value);
  useSettingsStore.getState().setOne(key, value);
  if (key === SETTING_HAPTICS) setHapticsEnabled(value);
  if (key === SETTING_SOUND) setSoundEnabled(value);
}
