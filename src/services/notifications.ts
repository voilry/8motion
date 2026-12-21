/**
 * Local notifications (agent.md 15.1–15.2, T10.1–T10.2/T10.5/T10.6).
 *
 * Pure scheduling computation lives here so the reconciler can be tested in
 * Node with a fake scheduler. Platform access is lazy and isolated behind the
 * NotificationScheduler port; native modules are never touched at import time.
 *
 * Channels:
 *   system    default — plan ready, day reminders, quest timers
 *   interrupt high    — interrupt delivery
 *   quiet     low     — native watcher's persistent status
 * Native watcher channels use `system_watch` / `system_interrupt`, so these
 * JS channel ids cannot collide with them.
 */
import type { SqlDatabase } from '../data/db/driver';
import { MetaRepo, SettingsRepo } from '../data/repositories/settings';
import { PlansRepo } from '../data/repositories/plans';
import { appDayFor, readSchedule, type QuietHoursSetting } from './appSettings';
import { BUDGETS } from '../engine/constants';
import {
  addLocalDays,
  compareLocalDate,
  isQuietHours,
  localDateOf,
} from '../engine/clock';
import { questDeadline } from '../engine/quest/machine';
import { parsePlan } from '../engine/plan/schema';
import type { LocalDate, QuestTimer } from '../engine/types';
import { logger } from './logger';
import {
  readPermissions,
  recheckPermission,
  requestPermission,
  type PermissionAdapter,
  type PermissionState,
} from './permissions';

export type NotificationChannelId = 'system' | 'interrupt' | 'quiet';

/** Channel specs are kept data-only for tests; the platform maps importance. */
export const NOTIFICATION_CHANNELS = {
  system: { name: 'System', importance: 'DEFAULT' as const },
  interrupt: { name: 'Interrupt', importance: 'HIGH' as const },
  quiet: { name: 'Quiet', importance: 'LOW' as const },
} as const;

export type NotificationTapData =
  | { kind: 'quest'; questId: string }
  | { kind: 'interrupt'; questId: string }
  | { kind: 'complete_day'; date: string }
  | { kind: 'plan_reveal'; date: string }
  | { kind: 'nudge'; nudgeKey: string };

export interface WantedNotification {
  key: string;
  fingerprint: string;
  channel: NotificationChannelId;
  title: string;
  body: string;
  at: number;
  data: NotificationTapData;
}

export interface ScheduledNotificationRequest {
  key: string;
  channel: NotificationChannelId;
  title: string;
  body: string;
  at: number;
  data: NotificationTapData;
}

/** Platform seam. Production uses expo-notifications; tests use a fake. */
export interface NotificationScheduler {
  schedule(request: ScheduledNotificationRequest): Promise<string>;
  cancel(id: string): Promise<void>;
}

export interface ReconcileOptions {
  now?: Date;
  force?: boolean;
  scheduler?: NotificationScheduler;
}

export interface ReconcileResult {
  wanted: number;
  scheduled: number;
  cancelled: number;
  kept: number;
  failed: number;
  forced: boolean;
}

const SCHEDULE_KEY = 'notification_schedule';
const CLOCK_MARKER_KEY = 'notification_clock_marker';

interface StoredEntry {
  id: string;
  fingerprint: string;
  at: number;
}

type StoredSchedule = Record<string, StoredEntry>;

type NotificationsModule = typeof import('expo-notifications');

function loadExpoNotifications(): NotificationsModule | null {
  try {
    // Lazy so node tests importing this module never load the native layer.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-notifications') as NotificationsModule;
  } catch {
    return null;
  }
}

const pad = (n: number) => String(n).padStart(2, '0');

export function isLocalDateString(value: unknown): value is LocalDate {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

/** Epoch ms for a local date + HH:mm wall time. */
export function localInstant(date: LocalDate, time: string): number {
  const [y, m, d] = date.split('-').map(Number);
  const [h, min] = time.split(':').map(Number);
  return new Date(y, m - 1, d, h, min, 0, 0).getTime();
}

function addMinutesToLocal(
  date: LocalDate,
  time: string,
  minutes: number,
): { date: LocalDate; time: string } {
  const [y, m, d] = date.split('-').map(Number);
  const [h, min] = time.split(':').map(Number);
  const next = new Date(y, m - 1, d, h, min + minutes, 0, 0);
  return { date: localDateOf(next), time: `${pad(next.getHours())}:${pad(next.getMinutes())}` };
}

/** If `atMs` falls in quiet hours, move it to the next quiet-hours end. */
export function deferPastQuiet(atMs: number, quiet: QuietHoursSetting): number {
  if (!isQuietHours(new Date(atMs), quiet.start, quiet.end)) return atMs;
  const [h, m] = quiet.end.split(':').map(Number);
  const base = new Date(atMs);
  const candidate = new Date(
    base.getFullYear(),
    base.getMonth(),
    base.getDate(),
    h,
    m,
    0,
    0,
  );
  if (candidate.getTime() <= atMs) candidate.setDate(candidate.getDate() + 1);
  return candidate.getTime();
}

function fingerprintOf(w: Omit<WantedNotification, 'fingerprint'>): string {
  return JSON.stringify([w.key, w.channel, w.title, w.body, w.at, w.data]);
}

function wanted(
  input: Omit<WantedNotification, 'fingerprint'>,
): WantedNotification {
  return { ...input, fingerprint: fingerprintOf(input) };
}

function parseTimer(raw: string | null): QuestTimer | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as QuestTimer;
  } catch {
    return null;
  }
}

function parsePendingDate(db: SqlDatabase): LocalDate | null {
  const raw = new SettingsRepo(db).get<unknown>('reveal_pending_date');
  return isLocalDateString(raw) ? raw : null;
}

/**
 * Compute every notification that should exist for the current stored state.
 * Past-due items are never scheduled: the app handles them in-app/catch-up.
 */
export function computeWantedNotifications(
  db: SqlDatabase,
  now: Date = new Date(),
): WantedNotification[] {
  const settings = new SettingsRepo(db);
  if (settings.get<boolean>('notifications_enabled') === false) return [];

  const schedule = readSchedule(db);
  const quiet = schedule.quietHours;
  const today = appDayFor(db, now);
  const nowMs = now.getTime();
  const items: WantedNotification[] = [];

  // --- Plan-ready + authored nudges ---------------------------------------
  const activePlans = db.all<{ id: string; plan_json: string }>(
    `SELECT id, plan_json FROM plans WHERE status = 'active'`,
  );
  const parsedPlans = activePlans.flatMap((row) => {
    try {
      const parsed = parsePlan(JSON.parse(row.plan_json));
      return parsed.success ? [{ id: row.id, plan: parsed.plan }] : [];
    } catch {
      return [];
    }
  });

  const pendingDate = parsePendingDate(db);
  if (
    pendingDate &&
    activePlans.some((row) => row.id === new PlansRepo(db).activeForDate(pendingDate)?.id)
  ) {
    const revealAt = deferPastQuiet(localInstant(pendingDate, schedule.morningRevealTime), quiet);
    if (revealAt > nowMs) {
      items.push(
        wanted({
          key: `plan_ready:${pendingDate}`,
          channel: 'system',
          title: 'Plan ready',
          body: 'A new plan is waiting.',
          at: revealAt,
          data: { kind: 'plan_reveal', date: pendingDate },
        }),
      );
    }
  }

  // Gather authored nudges per day: quiet-hour and already-past nudges are
  // dropped, then the daily budget caps what is still deliverable today.
  const nudgesByDay = new Map<
    LocalDate,
    { key: string; planId: string; at: number; text: string; nudgeKey: string }[]
  >();
  for (const { id: planId, plan } of parsedPlans) {
    const primaryDay = plan.forDates[0];
    (plan.nudges ?? []).forEach((nudge, index) => {
      const day = nudge.day ?? primaryDay;
      if (!day || compareLocalDate(day, today) < 0) return;
      const at = localInstant(day, nudge.at);
      const list = nudgesByDay.get(day) ?? [];
      list.push({
        key: `nudge:${planId}:${day}:${nudge.key}:${index}`,
        planId,
        at,
        text: nudge.text,
        nudgeKey: `${day}:${nudge.key}`,
      });
      nudgesByDay.set(day, list);
    });
  }
  for (const entries of nudgesByDay.values()) {
    const sorted = [...entries].sort((a, b) => a.at - b.at || a.key.localeCompare(b.key));
    // Collapse identical route+instant duplicates before applying the daily
    // budget so an overlapping active plan cannot consume another plan's cap.
    const seen = new Set<string>();
    const deliverable = sorted.filter((entry) => {
      if (entry.at <= nowMs) return false;
      if (isQuietHours(new Date(entry.at), quiet.start, quiet.end)) return false;
      const dedupeKey = `${entry.nudgeKey}@${entry.at}`;
      if (seen.has(dedupeKey)) return false;
      seen.add(dedupeKey);
      return true;
    });
    for (const entry of deliverable.slice(0, BUDGETS.nudgesPerDay)) {
      items.push(
        wanted({
          key: entry.key,
          channel: 'system',
          title: 'The System',
          body: entry.text,
          at: entry.at,
          data: { kind: 'nudge', nudgeKey: entry.nudgeKey },
        }),
      );
    }
  }

  // --- Uncompleted active days --------------------------------------------
  const activeDays = db.all<{ local_date: string }>(
    `SELECT local_date FROM days WHERE state = 'active' ORDER BY local_date`,
  );
  for (const { local_date: day } of activeDays) {
    if (compareLocalDate(day, today) > 0) continue;
    const eveningClock = addMinutesToLocal(day, schedule.completeDayTime, 30);
    const eveningAt = deferPastQuiet(localInstant(eveningClock.date, eveningClock.time), quiet);
    const morningAt = deferPastQuiet(
      localInstant(addLocalDays(day, 1), schedule.morningRevealTime),
      quiet,
    );
    if (eveningAt > nowMs) {
      items.push(
        wanted({
          key: `day_open_evening:${day}`,
          channel: 'system',
          title: day === today ? 'Today is still open' : 'A day is still open',
          body: 'Close the day when you are ready.',
          at: eveningAt,
          data: { kind: 'complete_day', date: day },
        }),
      );
    }
    if (morningAt > nowMs) {
      items.push(
        wanted({
          key: `day_open_morning:${day}`,
          channel: 'system',
          title:
            day === addLocalDays(today, -1) ? 'Yesterday is still open' : 'A day is still open',
          body: 'Close the day when you are ready.',
          at: morningAt,
          data: { kind: 'complete_day', date: day },
        }),
      );
    }
  }

  // --- Active quest timers ------------------------------------------------
  const running = db.all<{
    id: string;
    title: string;
    timer_json: string | null;
    started_at: number | null;
  }>(
    `SELECT id, title, timer_json, started_at FROM quests
     WHERE state = 'in_progress' AND started_at IS NOT NULL`,
  );
  for (const row of running) {
    const timer = parseTimer(row.timer_json);
    if (!timer || timer.type !== 'finish_by' || row.started_at == null) continue;
    const deadline = questDeadline({
      timer,
      startedAt: row.started_at,
      clockDate: new Date(row.started_at),
    });
    if (deadline == null) continue;
    const at = deferPastQuiet(deadline, quiet);
    if (at <= nowMs) continue;
    items.push(
      wanted({
        key: `quest_timer:${row.id}`,
        channel: 'system',
        title: 'Time is up',
        body: row.title,
        at,
        data: { kind: 'quest', questId: row.id },
      }),
    );
  }

  // A quiet-hour deferral can land exactly on the next-morning reminder;
  // collapse identical route+instant duplicates so one state never pings twice.
  const deduped = new Map<string, WantedNotification>();
  for (const item of items.sort((a, b) => a.at - b.at || a.key.localeCompare(b.key))) {
    const dedupeKey = `${JSON.stringify(item.data)}@${item.at}`;
    const existing = deduped.get(dedupeKey);
    if (!existing || (item.key.startsWith('day_open_morning:') && !existing.key.startsWith('day_open_morning:'))) {
      deduped.set(dedupeKey, item);
    }
  }
  return [...deduped.values()].sort((a, b) => a.at - b.at || a.key.localeCompare(b.key));
}

function readStoredSchedule(db: SqlDatabase): StoredSchedule {
  const raw = new SettingsRepo(db).get<unknown>(SCHEDULE_KEY);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: StoredSchedule = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
    const candidate = value as Partial<StoredEntry>;
    if (
      typeof candidate.id === 'string' &&
      typeof candidate.fingerprint === 'string' &&
      typeof candidate.at === 'number'
    ) {
      out[key] = { id: candidate.id, fingerprint: candidate.fingerprint, at: candidate.at };
    }
  }
  return out;
}

function writeStoredSchedule(db: SqlDatabase, schedule: StoredSchedule): void {
  new SettingsRepo(db).set(SCHEDULE_KEY, schedule);
}

function clockMarker(now: Date): string {
  const timeZone = (() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone ?? '';
    } catch {
      return '';
    }
  })();
  return [timeZone, now.getTimezoneOffset(), localDateOf(now), now.getHours()].join('|');
}

export function createExpoNotificationScheduler(): NotificationScheduler {
  return {
    async schedule(request) {
      const Notifications = loadExpoNotifications();
      if (!Notifications) throw new Error('Notifications are unavailable on this platform.');
      return Notifications.scheduleNotificationAsync({
        content: {
          title: request.title,
          body: request.body,
          data: request.data as unknown as Record<string, unknown>,
          sound: false,
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: new Date(request.at),
          channelId: request.channel,
        },
      });
    },
    async cancel(id) {
      const Notifications = loadExpoNotifications();
      if (!Notifications) throw new Error('Notifications are unavailable on this platform.');
      await Notifications.cancelScheduledNotificationAsync(id);
    },
  };
}

export async function setupNotificationChannels(): Promise<boolean> {
  const Notifications = loadExpoNotifications();
  if (!Notifications || typeof Notifications.setNotificationChannelAsync !== 'function') {
    return false;
  }
  let ok = true;
  for (const [id, spec] of Object.entries(NOTIFICATION_CHANNELS)) {
    try {
      await Notifications.setNotificationChannelAsync(id, {
        name: spec.name,
        importance: Notifications.AndroidImportance[spec.importance],
        sound: null,
        enableVibrate: id !== 'quiet',
        showBadge: true,
      });
    } catch (error) {
      ok = false;
      logger.warn('notifications', 'channel setup failed', { channel: id, error: String(error) });
    }
  }
  return ok;
}

export function notificationBehavior(enabled: boolean, quiet: boolean) {
  const show = enabled && !quiet;
  return {
    shouldShowBanner: show,
    shouldShowList: show,
    shouldPlaySound: false,
    shouldSetBadge: false,
  };
}

export function installNotificationHandler(db: SqlDatabase): boolean {
  const Notifications = loadExpoNotifications();
  if (!Notifications || typeof Notifications.setNotificationHandler !== 'function') return false;
  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => {
        let enabled = true;
        let quiet = false;
        try {
          enabled = new SettingsRepo(db).get<boolean>('notifications_enabled') !== false;
          const schedule = readSchedule(db);
          quiet = isQuietHours(new Date(), schedule.quietHours.start, schedule.quietHours.end);
        } catch (error) {
          logger.warn('notifications', 'could not read notification preferences', {
            error: String(error),
          });
        }
        return notificationBehavior(enabled, quiet);
      },
    });
    return true;
  } catch (error) {
    logger.warn('notifications', 'notification handler unavailable', { error: String(error) });
    return false;
  }
}

const reconcileQueues = new WeakMap<SqlDatabase, Promise<ReconcileResult>>();

/**
 * Idempotent diff between wanted notifications and stored scheduled ids.
 * Same key + same fingerprint is kept; changed/stale entries are cancelled;
 * missing entries are scheduled. `force` re-syncs everything (boot/zone change).
 * Calls against one database are serialized so concurrent boot/resume/close
 * passes cannot both observe an empty id map and schedule duplicates.
 */
export function reconcileNotifications(
  db: SqlDatabase,
  options: ReconcileOptions = {},
): Promise<ReconcileResult> {
  const previous = reconcileQueues.get(db) ?? Promise.resolve();
  const run = previous
    .catch(() => undefined)
    .then(() => reconcileNotificationsNow(db, options));
  reconcileQueues.set(db, run);
  const clear = () => {
    if (reconcileQueues.get(db) === run) reconcileQueues.delete(db);
  };
  run.then(clear, clear);
  return run;
}

async function reconcileNotificationsNow(
  db: SqlDatabase,
  options: ReconcileOptions,
): Promise<ReconcileResult> {
  const now = options.now ?? new Date();
  const scheduler = options.scheduler ?? createExpoNotificationScheduler();
  const meta = new MetaRepo(db);
  const marker = clockMarker(now);
  const previousMarker = meta.get(CLOCK_MARKER_KEY);
  const forced = options.force === true || previousMarker !== marker;

  const wantedList = computeWantedNotifications(db, now);
  const wantedByKey = new Map(wantedList.map((item) => [item.key, item]));
  const stored = readStoredSchedule(db);
  const next: StoredSchedule = {};
  const blocked = new Set<string>();
  let scheduled = 0;
  let cancelled = 0;
  let kept = 0;
  let failed = 0;

  for (const [key, entry] of Object.entries(stored)) {
    const want = wantedByKey.get(key);
    if (!forced && want && want.fingerprint === entry.fingerprint) {
      next[key] = entry;
      kept += 1;
      continue;
    }
    try {
      await scheduler.cancel(entry.id);
      cancelled += 1;
    } catch (error) {
      // Keep the old id so a later reconcile retries the cancel instead of
      // losing track of a notification that may still be scheduled.
      next[key] = entry;
      blocked.add(key);
      failed += 1;
      logger.warn('notifications', 'cancel failed', { key, error: String(error) });
    }
  }

  for (const item of wantedList) {
    if (next[item.key] || blocked.has(item.key)) continue;
    try {
      const id = await scheduler.schedule({
        key: item.key,
        channel: item.channel,
        title: item.title,
        body: item.body,
        at: item.at,
        data: item.data,
      });
      next[item.key] = { id, fingerprint: item.fingerprint, at: item.at };
      scheduled += 1;
    } catch (error) {
      failed += 1;
      logger.warn('notifications', 'schedule failed', { key: item.key, error: String(error) });
    }
  }

  writeStoredSchedule(db, next);
  meta.set(CLOCK_MARKER_KEY, marker);
  return {
    wanted: wantedList.length,
    scheduled,
    cancelled,
    kept,
    failed,
    forced,
  };
}

// ---------------------------------------------------------------------------
// Deep links from taps
// ---------------------------------------------------------------------------

export interface NotificationRoute {
  pathname: '/quest/[questId]' | '/interrupt' | '/complete-day' | '/plan-reveal' | '/(tabs)';
  params: Record<string, string>;
}

export interface NotificationResponseLike {
  notification?: {
    request?: {
      content?: {
        data?: unknown;
      };
    };
  };
}

/** Minimal platform seam for tap responses; tests inject a fake. */
export interface NotificationResponseSource {
  getLastNotificationResponse?: () => unknown;
  getLastNotificationResponseAsync?: () => Promise<unknown>;
  clearLastNotificationResponse?: () => void;
  addNotificationResponseReceivedListener?: (
    listener: (response: NotificationResponseLike) => void,
  ) => { remove(): void };
}

function decode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function parseQuery(query: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of query.split('&')) {
    if (!part) continue;
    const [rawKey, ...rest] = part.split('=');
    if (!rawKey) continue;
    out[decode(rawKey)] = decode(rest.join('='));
  }
  return out;
}

function routeFromUrl(raw: string): NotificationRoute | null {
  const stripped = raw.replace(/^[a-zA-Z0-9][a-zA-Z0-9+.-]*:\/\//, '');
  const [beforeQuery, ...queryParts] = stripped.split('?');
  const query = parseQuery(queryParts.join('?'));
  const segments = (beforeQuery ?? '').split('/').filter(Boolean);
  const head = (segments.shift() ?? '').toLowerCase();
  const questId = query.questId || segments[0] || '';
  if (head === 'quest' && questId) {
    return { pathname: '/quest/[questId]', params: { questId } };
  }
  if (head === 'interrupt') {
    return { pathname: '/interrupt', params: questId ? { questId } : {} };
  }
  if (head === 'complete-day' || head === 'complete_day') {
    const date = query.date;
    return { pathname: '/complete-day', params: isLocalDateString(date) ? { date } : {} };
  }
  if (head === 'plan-reveal' || head === 'plan_reveal') {
    const date = query.date;
    return { pathname: '/plan-reveal', params: isLocalDateString(date) ? { date } : {} };
  }
  if (head === 'nudge') {
    return { pathname: '/(tabs)', params: {} };
  }
  return null;
}

export function routeFromTapData(data: unknown): NotificationRoute | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const record = data as Record<string, unknown>;
  if (typeof record.url === 'string') {
    const fromUrl = routeFromUrl(record.url);
    if (fromUrl) return fromUrl;
  }
  const kind = record.kind;
  if (kind === 'quest' && typeof record.questId === 'string' && record.questId.length > 0) {
    return { pathname: '/quest/[questId]', params: { questId: record.questId } };
  }
  if (kind === 'interrupt') {
    const questId = typeof record.questId === 'string' ? record.questId : '';
    return { pathname: '/interrupt', params: questId ? { questId } : {} };
  }
  if (kind === 'complete_day') {
    const date = record.date;
    return { pathname: '/complete-day', params: isLocalDateString(date) ? { date } : {} };
  }
  if (kind === 'plan_reveal') {
    const date = record.date;
    return { pathname: '/plan-reveal', params: isLocalDateString(date) ? { date } : {} };
  }
  if (kind === 'nudge') {
    return { pathname: '/(tabs)', params: {} };
  }
  return null;
}

export function notificationTapRoute(
  response: NotificationResponseLike | null | undefined,
): NotificationRoute | null {
  return routeFromTapData(response?.notification?.request?.content?.data);
}

/**
 * Prefer a tap captured while boot was still running over the cold-start
 * response; both can exist when a user taps during startup.
 */
export function resolveNotificationLaunchRoute(
  initial: NotificationRoute | null,
  queued: NotificationRoute[],
): NotificationRoute | null {
  for (let i = queued.length - 1; i >= 0; i -= 1) {
    const route = queued[i];
    if (route) return route;
  }
  return initial;
}

/** Cold-start tap: read the launch response once, then clear it. */
export async function getInitialNotificationRoute(
  source?: NotificationResponseSource,
): Promise<NotificationRoute | null> {
  const Notifications =
    source ?? (loadExpoNotifications() as unknown as NotificationResponseSource | null);
  if (!Notifications) return null;
  try {
    const response =
      typeof Notifications.getLastNotificationResponse === 'function'
        ? await Notifications.getLastNotificationResponse()
        : await Notifications.getLastNotificationResponseAsync?.();
    if (!response) return null;
    const route = notificationTapRoute(response as NotificationResponseLike);
    try {
      Notifications.clearLastNotificationResponse?.();
    } catch {
      // Clearing is best effort; route selection is idempotent.
    }
    return route;
  } catch (error) {
    logger.warn('notifications', 'could not read launch response', { error: String(error) });
    return null;
  }
}

/** Warm tap listener; returns an unsubscribe function. */
export function subscribeNotificationResponses(
  onRoute: (route: NotificationRoute) => void,
  source?: NotificationResponseSource,
): () => void {
  const Notifications =
    source ?? (loadExpoNotifications() as unknown as NotificationResponseSource | null);
  if (
    !Notifications ||
    typeof Notifications.addNotificationResponseReceivedListener !== 'function'
  ) {
    return () => undefined;
  }
  const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
    const route = notificationTapRoute(response);
    try {
      Notifications.clearLastNotificationResponse?.();
    } catch {
      // Best effort; the stored response is only a cold-start fallback.
    }
    if (route) onRoute(route);
  });
  return () => subscription.remove();
}

function resolveNotificationAdapter(): PermissionAdapter {
  // Lazy so Node tests never load the native permission adapter.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return (require('./permissionAdapters') as typeof import('./permissionAdapters'))
    .notificationAdapter;
}

/** Permission flow via the existing permission state machine and adapter. */
export async function requestNotificationPermission(
  db: SqlDatabase,
  adapter?: PermissionAdapter,
): Promise<PermissionState> {
  return requestPermission(db, 'notifications', adapter ?? resolveNotificationAdapter());
}

/**
 * Re-check notification permission after returning from system settings.
 * An explicit "skip" is a user choice, not a stale grant, so a passive
 * re-check never overwrites it; only an explicit request can change it.
 */
export async function recheckNotificationPermission(
  db: SqlDatabase,
  adapter?: PermissionAdapter,
): Promise<PermissionState> {
  if (readPermissions(db).notifications === 'skipped') return 'skipped';
  return recheckPermission(db, 'notifications', adapter ?? resolveNotificationAdapter());
}
