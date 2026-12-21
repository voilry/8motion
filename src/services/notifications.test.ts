/**
 * Notifications service tests (agent.md 15.1–15.2, T10.1/T10.2/T10.5/T10.6).
 * Pure computation, the idempotent reconciler with a fake scheduler, deep
 * links and the permission hand-off all run in the Node project.
 */
import { freshTestDb } from '../data/testUtils';
import { DaysRepo } from '../data/repositories/days';
import { PlansRepo } from '../data/repositories/plans';
import { MetaRepo, SettingsRepo } from '../data/repositories/settings';
import { compilePlan } from '../engine/plan/compile';
import { VALID_PLAN } from '../engine/plan/fixtures';
import type { Plan } from '../engine/types';
import { writePermission, readPermissions, type PermissionAdapter } from './permissions';
import { startQuest } from './questActions';
import {
  computeWantedNotifications,
  deferPastQuiet,
  getInitialNotificationRoute,
  notificationBehavior,
  notificationTapRoute,
  reconcileNotifications,
  recheckNotificationPermission,
  requestNotificationPermission,
  resolveNotificationLaunchRoute,
  routeFromTapData,
  subscribeNotificationResponses,
  type NotificationResponseSource,
  type NotificationScheduler,
  type NotificationRoute,
  type ScheduledNotificationRequest,
} from './notifications';
import { DEFAULT_SCHEDULE, writeSchedule } from './appSettings';

const TODAY = '2026-03-16';
const TOMORROW = '2026-03-17';
const at = (day: number, hour: number, minute = 0) => new Date(2026, 2, day, hour, minute, 0, 0);
const todayAt = (hour: number, minute = 0) => at(16, hour, minute);

let planCounter = 0;

function seedPlan(db: ReturnType<typeof freshTestDb>, patch: Partial<Plan> = {}): Plan {
  planCounter += 1;
  const base = JSON.parse(JSON.stringify(VALID_PLAN)) as Plan;
  const plan: Plan = {
    ...base,
    planId: patch.planId ?? `plan-notify-${planCounter}`,
    generatedAt: 1_773_849_600_000,
    ...patch,
  };
  new PlansRepo(db).insertCompiled(plan, compilePlan(plan));
  return plan;
}

class FakeScheduler implements NotificationScheduler {
  readonly requests = new Map<string, ScheduledNotificationRequest>();
  readonly cancels: string[] = [];
  readonly failCancel = new Set<string>();
  failSchedules = false;
  private nextId = 0;

  async schedule(request: ScheduledNotificationRequest): Promise<string> {
    if (this.failSchedules) throw new Error('schedule failed');
    const id = `scheduled-${++this.nextId}`;
    this.requests.set(id, request);
    return id;
  }

  async cancel(id: string): Promise<void> {
    if (this.failCancel.has(id)) throw new Error('cancel failed');
    this.cancels.push(id);
    this.requests.delete(id);
  }
}

const storedSchedule = (db: ReturnType<typeof freshTestDb>) =>
  new SettingsRepo(db).get<Record<string, { id: string }>>('notification_schedule') ?? {};

describe('computeWantedNotifications', () => {
  it('schedules plan ready for an active pending reveal at the morning time', () => {
    const db = freshTestDb();
    seedPlan(db, { forDates: [TOMORROW] });
    new SettingsRepo(db).set('reveal_pending_date', TOMORROW);

    const items = computeWantedNotifications(db, todayAt(12));
    const ready = items.find((item) => item.key === `plan_ready:${TOMORROW}`);
    expect(ready).toMatchObject({
      channel: 'system',
      title: 'Plan ready',
      data: { kind: 'plan_reveal', date: TOMORROW },
    });
    expect(ready?.at).toBe(at(17, 7).getTime());
  });

  it('does not announce a pending reveal whose plan is missing', () => {
    const db = freshTestDb();
    new SettingsRepo(db).set('reveal_pending_date', TOMORROW);
    expect(computeWantedNotifications(db, todayAt(12))).toEqual([]);
  });

  it('caps authored nudges per day and drops quiet-hour and past nudges', () => {
    const db = freshTestDb();
    const plan = seedPlan(db, {
      forDates: [TODAY],
      nudges: [
        { key: 'n1', at: '12:30', text: 'Drink water before the next block.' },
        { key: 'n2', at: '13:30', text: 'Stand up and look out the window.' },
        { key: 'n3', at: '14:30', text: 'Clear one small thing from the desk.' },
        { key: 'n4', at: '15:30', text: 'Start the next block with one sentence.' },
        { key: 'n5', at: '16:30', text: 'This one exceeds the daily cap.' },
        { key: 'quiet', at: '23:00', text: 'Never delivered during quiet hours.' },
        { key: 'past', at: '09:00', text: 'This time already passed.' },
      ],
    });

    const nudges = computeWantedNotifications(db, todayAt(12)).filter((item) =>
      item.key.startsWith(`nudge:${plan.planId}:`),
    );
    expect(nudges).toHaveLength(4);
    expect(nudges.map((item) => item.body)).toEqual([
      'Drink water before the next block.',
      'Stand up and look out the window.',
      'Clear one small thing from the desk.',
      'Start the next block with one sentence.',
    ]);
    expect(nudges[0]?.data).toEqual({ kind: 'nudge', nudgeKey: `${TODAY}:n1` });
  });

  it('collapses duplicate authored nudges across active plans before the daily cap', () => {
    const db = freshTestDb();
    seedPlan(db, {
      planId: 'plan-shared-a',
      forDates: [TODAY],
      nudges: [
        { key: 'n1', at: '12:30', text: 'First nudge.' },
        { key: 'n2', at: '13:30', text: 'Second nudge.' },
        { key: 'n3', at: '14:30', text: 'Third nudge.' },
        { key: 'n4', at: '15:30', text: 'Fourth nudge.' },
      ],
    });
    seedPlan(db, {
      planId: 'plan-shared-b',
      forDates: [TODAY],
      nudges: [
        { key: 'n1', at: '12:30', text: 'First nudge.' },
        { key: 'n5', at: '16:30', text: 'Fifth distinct nudge.' },
      ],
    });

    const nudges = computeWantedNotifications(db, todayAt(12)).filter(
      (item) => item.data.kind === 'nudge',
    );
    expect(nudges).toHaveLength(4);
    expect(nudges.map((item) => item.body)).toEqual([
      'First nudge.',
      'Second nudge.',
      'Third nudge.',
      'Fourth nudge.',
    ]);
  });

  it('reminds for an active unclosed day in the evening and next morning', () => {
    const db = freshTestDb();
    writeSchedule(db, {
      ...DEFAULT_SCHEDULE,
      completeDayTime: '21:30',
      quietHours: { start: '23:00', end: '07:00' },
    });
    const days = new DaysRepo(db);
    days.ensure(TODAY);
    days.markOpened(TODAY, todayAt(8).getTime());

    const items = computeWantedNotifications(db, todayAt(12));
    const evening = items.find((item) => item.key === `day_open_evening:${TODAY}`);
    const morning = items.find((item) => item.key === `day_open_morning:${TODAY}`);
    expect(evening?.at).toBe(todayAt(22).getTime());
    expect(evening?.data).toEqual({ kind: 'complete_day', date: TODAY });
    expect(morning?.at).toBe(at(17, 7).getTime());
    expect(morning?.body).toBe('Close the day when you are ready.');
  });

  it('collapses an evening reminder deferred into the next morning with the morning one', () => {
    const db = freshTestDb();
    const days = new DaysRepo(db);
    days.ensure(TODAY);
    days.markOpened(TODAY, todayAt(8).getTime());

    const dayItems = computeWantedNotifications(db, todayAt(12)).filter((item) =>
      item.key.startsWith('day_open_'),
    );
    expect(dayItems).toHaveLength(1);
    expect(dayItems[0]?.key).toBe(`day_open_morning:${TODAY}`);
    expect(dayItems[0]?.at).toBe(at(17, 7).getTime());
  });

  it('schedules an in-progress finish-by timer, deferred past quiet hours', () => {
    const db = freshTestDb();
    const plan = seedPlan(db, {
      forDates: [TODAY],
      dungeons: [
        {
          ...VALID_PLAN.dungeons[0]!,
          floors: [
            { ...VALID_PLAN.dungeons[0]!.floors[0]!, timer: { type: 'finish_by', minutes: 120 } },
            VALID_PLAN.dungeons[0]!.floors[1]!,
          ],
        },
      ],
    });
    const row = db.first<{ id: string }>(
      'SELECT id FROM quests WHERE plan_id = ? AND local_key = ?',
      [plan.planId, 'floor-1'],
    )!;
    startQuest(db, row.id, todayAt(21).getTime());

    const item = computeWantedNotifications(db, todayAt(21, 5)).find(
      (candidate) => candidate.key === `quest_timer:${row.id}`,
    );
    expect(item).toMatchObject({
      channel: 'system',
      title: 'Time is up',
      data: { kind: 'quest', questId: row.id },
    });
    expect(item?.at).toBe(at(17, 7).getTime());
  });

  it('ignores quests that are not running and returns nothing when notifications are off', () => {
    const db = freshTestDb();
    seedPlan(db, { forDates: [TODAY] });
    expect(
      computeWantedNotifications(db, todayAt(12)).filter((item) =>
        item.key.startsWith('quest_timer:'),
      ),
    ).toEqual([]);

    new SettingsRepo(db).set('notifications_enabled', false);
    expect(computeWantedNotifications(db, todayAt(12))).toEqual([]);
  });
});

describe('deferPastQuiet', () => {
  const quiet = { start: '22:00', end: '07:00' };

  it('leaves daytime instants alone', () => {
    const value = todayAt(15).getTime();
    expect(deferPastQuiet(value, quiet)).toBe(value);
  });

  it('moves an overnight instant to the next morning', () => {
    expect(deferPastQuiet(todayAt(23).getTime(), quiet)).toBe(at(17, 7).getTime());
  });

  it('moves an early-morning instant to the same day end', () => {
    expect(deferPastQuiet(todayAt(6, 30).getTime(), quiet)).toBe(todayAt(7).getTime());
  });

  it('treats equal start and end as never quiet', () => {
    const value = todayAt(23).getTime();
    expect(deferPastQuiet(value, { start: '22:00', end: '22:00' })).toBe(value);
  });
});

describe('reconcileNotifications', () => {
  const nudgePlan = (db: ReturnType<typeof freshTestDb>, text = 'Drink water.') =>
    seedPlan(db, {
      forDates: [TODAY],
      nudges: [{ key: 'n1', at: '18:00', text }],
    });

  it('is idempotent: a repeated run keeps the same scheduled id', async () => {
    const db = freshTestDb();
    const plan = nudgePlan(db);
    const scheduler = new FakeScheduler();

    const first = await reconcileNotifications(db, { now: todayAt(12), scheduler });
    expect(first).toMatchObject({ wanted: 1, scheduled: 1, cancelled: 0, kept: 0, failed: 0 });
    const stored = storedSchedule(db);
    const id = stored[`nudge:${plan.planId}:${TODAY}:n1:0`]?.id;
    expect(id).toBeTruthy();
    expect(scheduler.requests.size).toBe(1);

    const second = await reconcileNotifications(db, { now: todayAt(12, 5), scheduler });
    expect(second).toMatchObject({
      wanted: 1,
      scheduled: 0,
      cancelled: 0,
      kept: 1,
      failed: 0,
      forced: false,
    });
    expect(storedSchedule(db)[`nudge:${plan.planId}:${TODAY}:n1:0`]?.id).toBe(id);
    expect(scheduler.requests.size).toBe(1);
  });

  it('cancels stale entries when the wanted set shrinks', async () => {
    const db = freshTestDb();
    nudgePlan(db);
    const scheduler = new FakeScheduler();
    await reconcileNotifications(db, { now: todayAt(12), scheduler });

    new SettingsRepo(db).set('notifications_enabled', false);
    const result = await reconcileNotifications(db, { now: todayAt(12, 5), scheduler });
    expect(result).toMatchObject({ wanted: 0, scheduled: 0, cancelled: 1, kept: 0 });
    expect(storedSchedule(db)).toEqual({});
    expect(scheduler.requests.size).toBe(0);
  });

  it('force resync cancels and reschedules everything', async () => {
    const db = freshTestDb();
    nudgePlan(db);
    const scheduler = new FakeScheduler();
    await reconcileNotifications(db, { now: todayAt(12), scheduler });
    const before = [...scheduler.requests.keys()][0];

    const forced = await reconcileNotifications(db, {
      now: todayAt(12, 5),
      scheduler,
      force: true,
    });
    expect(forced).toMatchObject({ cancelled: 1, scheduled: 1, kept: 0, forced: true });
    expect(scheduler.requests.size).toBe(1);
    expect([...scheduler.requests.keys()][0]).not.toBe(before);
  });

  it('forces a resync when the clock hour changes', async () => {
    const db = freshTestDb();
    nudgePlan(db);
    const scheduler = new FakeScheduler();
    await reconcileNotifications(db, { now: todayAt(12), scheduler });
    const forced = await reconcileNotifications(db, { now: todayAt(13), scheduler });
    expect(forced.forced).toBe(true);
    expect(forced).toMatchObject({ cancelled: 1, scheduled: 1 });
  });

  it('retries a failed schedule on the next run without storing a phantom id', async () => {
    const db = freshTestDb();
    const plan = nudgePlan(db);
    const scheduler = new FakeScheduler();
    scheduler.failSchedules = true;

    const failed = await reconcileNotifications(db, { now: todayAt(12), scheduler });
    expect(failed).toMatchObject({ wanted: 1, scheduled: 0, failed: 1 });
    expect(storedSchedule(db)).toEqual({});

    scheduler.failSchedules = false;
    const retried = await reconcileNotifications(db, { now: todayAt(12, 5), scheduler });
    expect(retried).toMatchObject({ scheduled: 1, failed: 0 });
    expect(storedSchedule(db)[`nudge:${plan.planId}:${TODAY}:n1:0`]?.id).toBeTruthy();
  });

  it('keeps a failed cancel so a later run can retry it, then replaces it', async () => {
    const db = freshTestDb();
    const plan = nudgePlan(db);
    const scheduler = new FakeScheduler();
    await reconcileNotifications(db, { now: todayAt(12), scheduler });
    const key = `nudge:${plan.planId}:${TODAY}:n1:0`;
    const oldId = storedSchedule(db)[key]!.id;

    const updated: Plan = {
      ...plan,
      nudges: [{ key: 'n1', at: '18:00', text: 'Drink water and step outside.' }],
    };
    db.run('UPDATE plans SET plan_json = ? WHERE id = ?', [JSON.stringify(updated), plan.planId]);

    scheduler.failCancel.add(oldId);
    const blocked = await reconcileNotifications(db, { now: todayAt(12, 5), scheduler });
    expect(blocked).toMatchObject({ wanted: 1, cancelled: 0, scheduled: 0, failed: 1 });
    expect(storedSchedule(db)[key]?.id).toBe(oldId);
    expect(scheduler.requests.has(oldId)).toBe(true);

    scheduler.failCancel.delete(oldId);
    const recovered = await reconcileNotifications(db, { now: todayAt(12, 10), scheduler });
    expect(recovered).toMatchObject({ cancelled: 1, scheduled: 1, failed: 0 });
    expect(storedSchedule(db)[key]?.id).not.toBe(oldId);
    expect(scheduler.requests.has(oldId)).toBe(false);
  });
});

describe('notification taps and behavior', () => {
  it('maps every tap payload to a route', () => {
    expect(routeFromTapData({ kind: 'quest', questId: 'q1' })).toEqual({
      pathname: '/quest/[questId]',
      params: { questId: 'q1' },
    });
    expect(routeFromTapData({ kind: 'interrupt', questId: 'q2' })).toEqual({
      pathname: '/interrupt',
      params: { questId: 'q2' },
    });
    expect(routeFromTapData({ kind: 'complete_day', date: TODAY })).toEqual({
      pathname: '/complete-day',
      params: { date: TODAY },
    });
    expect(routeFromTapData({ kind: 'plan_reveal', date: TOMORROW })).toEqual({
      pathname: '/plan-reveal',
      params: { date: TOMORROW },
    });
    expect(routeFromTapData({ kind: 'nudge', nudgeKey: `${TODAY}:n1` })).toEqual({
      pathname: '/(tabs)',
      params: {},
    });
  });

  it('accepts 8motion deep-link URLs and ignores invalid payloads', () => {
    expect(routeFromTapData({ url: '8motion://interrupt?questId=q2' })).toEqual({
      pathname: '/interrupt',
      params: { questId: 'q2' },
    });
    expect(routeFromTapData({ url: '8motion://complete-day?date=2026-03-16' })).toEqual({
      pathname: '/complete-day',
      params: { date: TODAY },
    });
    expect(routeFromTapData({ url: '8motion://plan-reveal?date=2026-03-17' })).toEqual({
      pathname: '/plan-reveal',
      params: { date: TOMORROW },
    });
    expect(routeFromTapData({ url: '8motion://nudge' })).toEqual({
      pathname: '/(tabs)',
      params: {},
    });
    expect(routeFromTapData({ kind: 'complete_day', date: 'not-a-date' })).toEqual({
      pathname: '/complete-day',
      params: {},
    });
    expect(routeFromTapData(null)).toBeNull();
    expect(routeFromTapData({ kind: 'unknown' })).toBeNull();
  });

  it('reads the tap route from an expo notification response', () => {
    expect(
      notificationTapRoute({
        notification: { request: { content: { data: { kind: 'quest', questId: 'q3' } } } },
      }),
    ).toEqual({ pathname: '/quest/[questId]', params: { questId: 'q3' } });
    expect(notificationTapRoute(null)).toBeNull();
  });

  it('hides banners during quiet hours or when notifications are off', () => {
    expect(notificationBehavior(true, false)).toMatchObject({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
    });
    expect(notificationBehavior(true, true).shouldShowBanner).toBe(false);
    expect(notificationBehavior(false, false).shouldShowList).toBe(false);
  });

  it('reads and clears the cold-start response through the platform seam', async () => {
    let cleared = false;
    const source: NotificationResponseSource = {
      getLastNotificationResponse: () => ({
        notification: {
          request: { content: { data: { kind: 'plan_reveal', date: TODAY } } },
        },
      }),
      clearLastNotificationResponse: () => {
        cleared = true;
      },
    };
    expect(await getInitialNotificationRoute(source)).toEqual({
      pathname: '/plan-reveal',
      params: { date: TODAY },
    });
    expect(cleared).toBe(true);
  });

  it('subscribes to warm taps and unsubscribes cleanly', () => {
    let listener: ((response: unknown) => void) | null = null;
    let removed = false;
    let cleared = 0;
    const source: NotificationResponseSource = {
      addNotificationResponseReceivedListener: (cb) => {
        listener = cb as (response: unknown) => void;
        return {
          remove: () => {
            removed = true;
          },
        };
      },
      clearLastNotificationResponse: () => {
        cleared += 1;
      },
    };
    const routes: NotificationRoute[] = [];
    const unsubscribe = subscribeNotificationResponses((route) => routes.push(route), source);
    listener!({
      notification: { request: { content: { data: { kind: 'interrupt', questId: 'q9' } } } },
    });
    expect(routes).toEqual([{ pathname: '/interrupt', params: { questId: 'q9' } }]);
    expect(cleared).toBe(1);
    unsubscribe();
    expect(removed).toBe(true);
  });

  it('prefers a tap queued during boot over the launch response', () => {
    const initial: NotificationRoute = {
      pathname: '/complete-day',
      params: { date: TODAY },
    };
    const queued: NotificationRoute = {
      pathname: '/quest/[questId]',
      params: { questId: 'q7' },
    };
    expect(resolveNotificationLaunchRoute(initial, [queued])).toEqual(queued);
    expect(resolveNotificationLaunchRoute(initial, [])).toEqual(initial);
    expect(resolveNotificationLaunchRoute(null, [])).toBeNull();
  });
});

describe('notification permission hand-off', () => {
  const adapter = (status: 'granted' | 'denied' | 'unavailable'): PermissionAdapter => ({
    getStatus: async () => status,
    request: async () => status,
  });

  it('never overwrites an explicit skip on a passive recheck', async () => {
    const db = freshTestDb();
    writePermission(db, 'notifications', 'skipped');
    expect(await recheckNotificationPermission(db, adapter('granted'))).toBe('skipped');
    expect(readPermissions(db).notifications).toBe('skipped');
  });

  it('records a passive recheck from the real platform state', async () => {
    const db = freshTestDb();
    expect(await recheckNotificationPermission(db, adapter('denied'))).toBe('denied');
    expect(readPermissions(db).notifications).toBe('denied');
  });

  it('lets an explicit request replace skip and records denial honestly', async () => {
    const db = freshTestDb();
    writePermission(db, 'notifications', 'skipped');
    expect(await requestNotificationPermission(db, adapter('granted'))).toBe('granted');
    expect(readPermissions(db).notifications).toBe('granted');

    writePermission(db, 'notifications', 'skipped');
    expect(await requestNotificationPermission(db, adapter('denied'))).toBe('denied');
    expect(readPermissions(db).notifications).toBe('denied');

    expect(await requestNotificationPermission(db, adapter('unavailable'))).toBe('unavailable');
    expect(readPermissions(db).notifications).toBe('unavailable');
  });
});

describe('notification scheduling metadata', () => {
  it('stores the clock marker so a later boot can detect a zone/clock change', async () => {
    const db = freshTestDb();
    seedPlan(db, {
      forDates: [TODAY],
      nudges: [{ key: 'n1', at: '18:00', text: 'One nudge.' }],
    });
    const scheduler = new FakeScheduler();
    await reconcileNotifications(db, { now: todayAt(12), scheduler });
    expect(new MetaRepo(db).get('notification_clock_marker')).toContain('|12');
  });
});
