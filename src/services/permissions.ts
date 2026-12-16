/**
 * Platform-neutral permission state machine.
 *
 * The UI never pretends an unavailable platform API was granted. Each adapter
 * reports one honest state; the service persists that observation and makes
 * resume/retry behavior deterministic for Android.
 */
import type { SqlDatabase } from '../data/db/driver';
import { SettingsRepo } from '../data/repositories/settings';

export const PERMISSION_IDS = ['usage', 'battery', 'notifications', 'health'] as const;
export type PermissionId = (typeof PERMISSION_IDS)[number];
export type PermissionState = 'unknown' | 'granted' | 'denied' | 'unavailable' | 'skipped';

export interface PermissionAdapter {
  getStatus(): Promise<PermissionState>;
  request?(): Promise<PermissionState>;
  openSettings?(): Promise<void>;
}

export type PermissionMap = Record<PermissionId, PermissionState>;

export const DEFAULT_PERMISSIONS: PermissionMap = {
  usage: 'unknown',
  battery: 'unknown',
  notifications: 'unknown',
  health: 'unknown',
};

const SETTINGS_KEY = 'permissions';

const isPermissionState = (value: unknown): value is PermissionState =>
  typeof value === 'string' &&
  ['unknown', 'granted', 'denied', 'unavailable', 'skipped'].includes(value);

export function readPermissions(db: SqlDatabase): PermissionMap {
  const raw = new SettingsRepo(db).get<unknown>(SETTINGS_KEY);
  const rawRecord = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const result = { ...DEFAULT_PERMISSIONS };
  for (const id of PERMISSION_IDS) {
    const value = rawRecord[id];
    if (isPermissionState(value)) result[id] = value;
  }
  return result;
}

export function writePermission(
  db: SqlDatabase,
  id: PermissionId,
  state: PermissionState,
): PermissionMap {
  const current = readPermissions(db);
  const next = { ...current, [id]: state };
  new SettingsRepo(db).set(SETTINGS_KEY, next);
  return next;
}

export function skipPermission(db: SqlDatabase, id: PermissionId): PermissionMap {
  return writePermission(db, id, 'skipped');
}

export async function requestPermission(
  db: SqlDatabase,
  id: PermissionId,
  adapter: PermissionAdapter,
): Promise<PermissionState> {
  let state: PermissionState;
  try {
    const current = await adapter.getStatus();
    if (current === 'granted' || current === 'unavailable') {
      state = current;
    } else if (adapter.request) {
      state = await adapter.request();
    } else {
      state = 'unavailable';
    }
  } catch {
    state = 'unavailable';
  }
  writePermission(db, id, state);
  return state;
}

/** Re-check a permission after the user returns from system settings. */
export async function recheckPermission(
  db: SqlDatabase,
  id: PermissionId,
  adapter: PermissionAdapter,
): Promise<PermissionState> {
  let state: PermissionState;
  try {
    state = await adapter.getStatus();
  } catch {
    state = 'unavailable';
  }
  return writePermission(db, id, state)[id];
}

/** Re-check every provided permission on mount/resume; missing adapters become unavailable. */
export async function recheckAvailablePermissions(
  db: SqlDatabase,
  adapters: Partial<Record<PermissionId, PermissionAdapter>>,
): Promise<PermissionMap> {
  let current = readPermissions(db);
  for (const id of PERMISSION_IDS) {
    const adapter = adapters[id];
    if (!adapter) {
      current = writePermission(db, id, 'unavailable');
      continue;
    }
    try {
      current = writePermission(db, id, await adapter.getStatus());
    } catch {
      current = writePermission(db, id, 'unavailable');
    }
  }
  return current;
}

export async function openPermissionSettings(adapter: PermissionAdapter): Promise<void> {
  if (!adapter.openSettings) throw new Error('This permission cannot be changed from here.');
  await adapter.openSettings();
}
