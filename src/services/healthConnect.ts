/**
 * Health Connect read-only integration (steps, sleep and exercise).
 *
 * No package names, routes, heart rate or raw record payloads leave this
 * service. Consumers receive one aggregated summary. All native imports are
 * lazy and every client can be injected in Jest.
 */
import type { SqlDatabase } from '../data/db/driver';
import { SettingsRepo } from '../data/repositories/settings';
import type { VerificationSpec } from '../engine/types';
import type { PermissionState } from './permissions';

export type HealthRecordType = 'Steps' | 'SleepSession' | 'ExerciseSession';
export interface HealthPermission {
  accessType: 'read' | 'write';
  recordType: string;
}
export interface HealthReadOptions {
  timeRangeFilter: { operator: 'between'; startTime: string; endTime: string };
  ascendingOrder?: boolean;
  pageSize?: number;
  pageToken?: string;
}
export interface HealthClient {
  initialize(): Promise<boolean>;
  getSdkStatus(): Promise<number>;
  getGrantedPermissions(): Promise<HealthPermission[]>;
  requestPermission(permissions: HealthPermission[]): Promise<HealthPermission[]>;
  readRecords(recordType: HealthRecordType, options: HealthReadOptions): Promise<unknown>;
  openHealthConnectSettings?(): void;
}

export interface HealthDaySummary {
  steps: number;
  sleepMinutes: number;
  exerciseMinutes: number;
  workouts: number;
}
export type HealthSummaryResult =
  | { status: 'available'; summary: HealthDaySummary }
  | { status: 'unavailable'; reason: 'sdk' | 'permission' | 'read' | 'date' };
export type HealthVerification =
  | { status: 'met'; observed: number; required: number; metric: string }
  | { status: 'not_met'; observed: number; required: number; metric: string }
  | {
      status: 'unverifiable';
      reason: 'disabled' | 'unsupported' | 'invalid' | 'unavailable';
    };

const SDK_AVAILABLE = 3;
const CACHE_KEY = 'health_day_summaries';
const CACHE_TTL_MS = 5 * 60_000;
const REQUIRED: HealthPermission[] = [
  { accessType: 'read', recordType: 'Steps' },
  { accessType: 'read', recordType: 'SleepSession' },
  { accessType: 'read', recordType: 'ExerciseSession' },
];

let injectedClient: HealthClient | null = null;
let defaultClient: HealthClient | null = null;

export function setHealthClient(client: HealthClient | null): void {
  injectedClient = client;
}

function clientOrDefault(): HealthClient {
  if (injectedClient) return injectedClient;
  if (defaultClient) return defaultClient;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  defaultClient = require('react-native-health-connect') as HealthClient;
  return defaultClient;
}

function hasRequired(granted: HealthPermission[]): boolean {
  return REQUIRED.every((wanted) =>
    granted.some(
      (permission) =>
        permission.accessType === 'read' && permission.recordType === wanted.recordType,
    ),
  );
}

export async function healthPermissionStatus(
  client: HealthClient = clientOrDefault(),
): Promise<PermissionState> {
  try {
    if ((await client.getSdkStatus()) !== SDK_AVAILABLE) return 'unavailable';
    if (!(await client.initialize())) return 'unavailable';
    return hasRequired(await client.getGrantedPermissions()) ? 'granted' : 'denied';
  } catch {
    return 'unavailable';
  }
}

export async function requestHealthPermissions(
  client: HealthClient = clientOrDefault(),
): Promise<PermissionState> {
  try {
    if ((await client.getSdkStatus()) !== SDK_AVAILABLE) return 'unavailable';
    if (!(await client.initialize())) return 'unavailable';
    const granted = await client.requestPermission(REQUIRED);
    return hasRequired(granted) ? 'granted' : 'denied';
  } catch {
    return 'unavailable';
  }
}

export function openHealthSettings(client: HealthClient = clientOrDefault()): void {
  client.openHealthConnectSettings?.();
}

/** Live aggregate for verification. Permission revocation always fails open. */
export async function getDaySummary(
  localDate: string,
  windowDays = 1,
  client: HealthClient = clientOrDefault(),
): Promise<HealthSummaryResult> {
  const range = localDayRange(localDate, windowDays);
  if (!range) return { status: 'unavailable', reason: 'date' };
  const permission = await healthPermissionStatus(client);
  if (permission === 'denied') return { status: 'unavailable', reason: 'permission' };
  if (permission !== 'granted') return { status: 'unavailable', reason: 'sdk' };
  return readSummary(range.start, range.end, client);
}

/**
 * Short-lived per-day cache for the nightly digest. Permission state is
 * checked before touching the cache, so revoking access cannot leak old data.
 */
export async function getCachedDaySummary(
  db: SqlDatabase,
  localDate: string,
  now: number = Date.now(),
  client: HealthClient = clientOrDefault(),
): Promise<HealthSummaryResult> {
  const range = localDayRange(localDate, 1);
  if (!range) return { status: 'unavailable', reason: 'date' };
  const permission = await healthPermissionStatus(client);
  if (permission === 'denied') return { status: 'unavailable', reason: 'permission' };
  if (permission !== 'granted') return { status: 'unavailable', reason: 'sdk' };

  const settings = new SettingsRepo(db);
  const cache = readCache(settings.get<unknown>(CACHE_KEY));
  const hit = cache[localDate];
  if (hit && now - hit.fetchedAt >= 0 && now - hit.fetchedAt < CACHE_TTL_MS) {
    return { status: 'available', summary: hit.summary };
  }
  const result = await readSummary(range.start, range.end, client);
  if (result.status === 'available') {
    cache[localDate] = { fetchedAt: now, summary: result.summary };
    const recent = Object.entries(cache)
      .sort(([a], [b]) => b.localeCompare(a))
      .slice(0, 14);
    settings.set(CACHE_KEY, Object.fromEntries(recent));
  }
  return result;
}

export async function verifyQuestHealth(
  db: SqlDatabase,
  verification: VerificationSpec,
  localDate: string,
  client?: HealthClient,
): Promise<HealthVerification> {
  if (new SettingsRepo(db).get<boolean>('health_signals') !== true) {
    return { status: 'unverifiable', reason: 'disabled' };
  }
  const metric = verification.metric ?? '';
  if (!['steps', 'sleep_minutes', 'exercise_minutes'].includes(metric)) {
    return { status: 'unverifiable', reason: 'unsupported' };
  }
  if (
    typeof verification.minValue !== 'number' ||
    !Number.isFinite(verification.minValue) ||
    verification.minValue < 0
  ) {
    return { status: 'unverifiable', reason: 'invalid' };
  }
  let result: HealthSummaryResult;
  try {
    result = await getDaySummary(localDate, verification.windowDays ?? 1, client);
  } catch {
    return { status: 'unverifiable', reason: 'unavailable' };
  }
  if (result.status !== 'available') return { status: 'unverifiable', reason: 'unavailable' };
  const observed =
    metric === 'steps'
      ? result.summary.steps
      : metric === 'sleep_minutes'
        ? result.summary.sleepMinutes
        : result.summary.exerciseMinutes;
  return {
    status: observed >= verification.minValue ? 'met' : 'not_met',
    observed,
    required: verification.minValue,
    metric,
  };
}

async function readSummary(
  start: Date,
  end: Date,
  client: HealthClient,
): Promise<HealthSummaryResult> {
  try {
    const [steps, sleep, exercise] = await Promise.all([
      readAllRecords('Steps', start, end, client),
      readAllRecords('SleepSession', start, end, client),
      readAllRecords('ExerciseSession', start, end, client),
    ]);
    const stepCount = steps.reduce<number>((sum, record) => {
      const count = (record as { count?: unknown }).count;
      return sum + (typeof count === 'number' && Number.isFinite(count) ? Math.max(0, count) : 0);
    }, 0);
    const sleepMinutes = sleep.reduce<number>(
      (sum, record) => sum + intervalMinutes(record, start, end),
      0,
    );
    const exerciseMinutes = exercise.reduce<number>(
      (sum, record) => sum + intervalMinutes(record, start, end),
      0,
    );
    return {
      status: 'available',
      summary: {
        steps: Math.round(stepCount),
        sleepMinutes: Math.round(sleepMinutes),
        exerciseMinutes: Math.round(exerciseMinutes),
        workouts: exercise.length,
      },
    };
  } catch {
    return { status: 'unavailable', reason: 'read' };
  }
}

async function readAllRecords(
  type: HealthRecordType,
  start: Date,
  end: Date,
  client: HealthClient,
): Promise<unknown[]> {
  const records: unknown[] = [];
  const seenTokens = new Set<string>();
  let pageToken: string | undefined;
  do {
    const response = (await client.readRecords(type, {
      timeRangeFilter: {
        operator: 'between',
        startTime: start.toISOString(),
        endTime: end.toISOString(),
      },
      ascendingOrder: true,
      pageSize: 1000,
      ...(pageToken ? { pageToken } : {}),
    })) as { records?: unknown; pageToken?: unknown };
    if (Array.isArray(response?.records)) records.push(...response.records);
    const next = typeof response?.pageToken === 'string' ? response.pageToken : '';
    if (!next || seenTokens.has(next)) break;
    seenTokens.add(next);
    pageToken = next;
  } while (pageToken);
  return records;
}

function intervalMinutes(record: unknown, start: Date, end: Date): number {
  const value = record as { startTime?: unknown; endTime?: unknown };
  if (typeof value.startTime !== 'string' || typeof value.endTime !== 'string') return 0;
  const from = new Date(value.startTime).getTime();
  const until = new Date(value.endTime).getTime();
  if (!Number.isFinite(from) || !Number.isFinite(until)) return 0;
  return Math.max(0, Math.min(until, end.getTime()) - Math.max(from, start.getTime())) / 60_000;
}

function localDayRange(
  localDate: string,
  windowDays: number,
): { start: Date; end: Date } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(localDate)) return null;
  if (!Number.isInteger(windowDays) || windowDays < 1 || windowDays > 90) return null;
  const [year, month, day] = localDate.split('-').map(Number);
  const check = new Date(year!, month! - 1, day!);
  if (
    Number.isNaN(check.getTime()) ||
    check.getFullYear() !== year ||
    check.getMonth() !== month! - 1 ||
    check.getDate() !== day
  ) {
    return null;
  }
  return {
    start: new Date(year!, month! - 1, day! - windowDays + 1),
    end: new Date(year!, month! - 1, day! + 1),
  };
}

interface CacheEntry {
  fetchedAt: number;
  summary: HealthDaySummary;
}

function readCache(value: unknown): Record<string, CacheEntry> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const out: Record<string, CacheEntry> = {};
  for (const [date, entry] of Object.entries(value)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !entry || typeof entry !== 'object') continue;
    const candidate = entry as { fetchedAt?: unknown; summary?: unknown };
    const summary = candidate.summary as Partial<HealthDaySummary> | undefined;
    if (
      typeof candidate.fetchedAt !== 'number' ||
      !summary ||
      !['steps', 'sleepMinutes', 'exerciseMinutes', 'workouts'].every(
        (key) => typeof summary[key as keyof HealthDaySummary] === 'number',
      )
    ) {
      continue;
    }
    out[date] = { fetchedAt: candidate.fetchedAt, summary: summary as HealthDaySummary };
  }
  return out;
}
