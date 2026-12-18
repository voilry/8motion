/**
 * Bridge between the active plan and the Android system-eyes watcher.
 *
 * Native code owns detection while JS is dead. This module exports stable
 * rules, mirrors the daily interrupt budget, and reconciles the append-only
 * native event file. Drain is two-phase: SQLite commits first, then the native
 * file is acknowledged. A crash in between replays events; event_log receipts
 * make that replay idempotent.
 */
import type { SqlDatabase } from '../data/db/driver';
import { withTransaction } from '../data/db/driver';
import { PlansRepo } from '../data/repositories/plans';
import { QuestsRepo } from '../data/repositories/quests';
import { SettingsRepo } from '../data/repositories/settings';
import { BUDGETS } from '../engine/constants';
import { questReward, questStake } from '../engine/economy/progression';
import { extractWatchRules } from '../engine/plan/compile';
import { parsePlan } from '../engine/plan/schema';
import { deterministicId } from '../engine/rng';
import type { Plan } from '../engine/types';
import type {
  BudgetMirrorSnapshot,
  NativeWatchRule,
  SystemEyesModule,
} from '../../modules/system-eyes/src';
import { appDayFor, readSchedule } from './appSettings';
import { loadQuestDetail } from './gamePlan';
import { ProgressRepo } from '../data/repositories/progress';
import { activeOverride, applyOverrideToDate } from './overrides';
import { interruptStatus } from './interrupts';
import { acceptInterrupt, declineInterrupt } from './interruptFlow';
import { announceSealedEvents, type FiredSealedEvent } from './sealedEvents';
import { logger } from './logger';

export type WatchBridge = SystemEyesModule;

let injectedBridge: WatchBridge | null = null;
let loadedBridge: WatchBridge | null = null;

/** Test/native-environment injection. Passing null restores lazy loading. */
export function setWatchBridge(bridge: WatchBridge | null): void {
  injectedBridge = bridge;
  loadedBridge = null;
}

export function getWatchBridge(): WatchBridge {
  if (injectedBridge) return injectedBridge;
  if (loadedBridge) return loadedBridge;
  try {
    // Keep expo-modules-core out of node/Jest unless a test injects a bridge.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    loadedBridge = require('../../modules/system-eyes/src').SystemEyes as WatchBridge;
  } catch {
    loadedBridge = unavailableBridge;
  }
  return loadedBridge;
}

export interface WatchSyncResult {
  available: boolean;
  running: boolean;
  ruleCount: number;
}

/** Export today's rules and start only with explicit opt-in + OS access. */
export async function syncSystemEyes(
  db: SqlDatabase,
  now: Date = new Date(),
): Promise<WatchSyncResult> {
  const bridge = getWatchBridge();
  const available = bridge.getModuleVersion() > 0;
  if (!available) return { available: false, running: false, ruleCount: 0 };

  const today = appDayFor(db, now);
  const active = new PlansRepo(db).activeForDate(today);
  const plan = active ? parseActivePlan(active.planJson) : null;
  const rules = plan ? rulesForDate(plan, today) : [];
  const candidates = plan ? interruptCandidates(db, plan, active!.id, today) : [];
  const settings = new SettingsRepo(db);
  const usageEnabled = settings.get<boolean>('usage_signals') === true;

  bridge.syncRules(JSON.stringify(rules));
  bridge.syncInterruptCandidates(JSON.stringify(candidates));
  bridge.syncCategoryOverrides(JSON.stringify(readCategoryOverrides(db)));
  bridge.setOverlayEnabled(settings.get<boolean>('overlay_interrupts') === true);

  const schedule = readSchedule(db);
  const interrupt = interruptStatus(db, now);
  bridge.syncBudgetMirror(
    JSON.stringify({
      date: today,
      interruptsFired: interrupt.firedCount,
      capPerDay: BUDGETS.interruptsPerDay,
      cooldownUntilMs: interrupt.cooldownUntil,
      quietStart: schedule.quietHours.start,
      quietEnd: schedule.quietHours.end,
      overrideActive: activeOverride(db, now) !== null,
      extraBudget: interrupt.extraBudget,
      dayBoundaryHour: schedule.dayBoundaryHour,
    } satisfies BudgetMirrorSnapshot),
  );

  let hasAccess = false;
  try {
    hasAccess = await bridge.hasUsageAccess();
  } catch {
    hasAccess = false;
  }
  const enabled = usageEnabled && hasAccess && rules.some((rule) => rule.nativeEligible);
  bridge.setWatcherEnabled(enabled);
  if (enabled) bridge.startWatcher();
  else bridge.stopWatcher();
  return { available: true, running: enabled, ruleCount: rules.length };
}

export interface NativeDrainResult {
  lines: number;
  applied: number;
  duplicates: number;
  ignored: number;
}

interface NativeEvent {
  type?: unknown;
  questId?: unknown;
  ruleId?: unknown;
  action?: unknown;
  at?: unknown;
}

/** Reconcile all native events in one transaction, then acknowledge the file. */
export function drainSystemEvents(db: SqlDatabase, now: Date = new Date()): NativeDrainResult {
  const bridge = getWatchBridge();
  if (bridge.getModuleVersion() <= 0) {
    return { lines: 0, applied: 0, duplicates: 0, ignored: 0 };
  }
  const raw = bridge.drainEvents();
  if (!raw.trim()) {
    bridge.ackEvents();
    mirrorNativeBudget(db, now);
    return { lines: 0, applied: 0, duplicates: 0, ignored: 0 };
  }

  const lines = raw.split('\n').filter((line) => line.trim().length > 0);
  const result: NativeDrainResult = { lines: lines.length, applied: 0, duplicates: 0, ignored: 0 };
  const announced: FiredSealedEvent[] = [];
  withTransaction(db, () => {
    for (const line of lines) {
      let event: NativeEvent;
      let at: number;
      try {
        event = JSON.parse(line) as NativeEvent;
        if (typeof event.at !== 'number' || !Number.isFinite(event.at)) throw new Error('bad at');
        at = event.at;
      } catch {
        result.ignored += 1;
        continue;
      }

      // The exact source line + timestamp is stable when an unacknowledged
      // draining file is replayed after process death.
      const receipt = db.first<{ id: number }>(
        "SELECT id FROM event_log WHERE type = 'native_watch_event' AND at = ? AND payload_json = ?",
        [at, line],
      );
      if (receipt) {
        result.duplicates += 1;
        continue;
      }
      db.run("INSERT INTO event_log (at, type, payload_json) VALUES (?, 'native_watch_event', ?)", [
        at,
        line,
      ]);

      try {
        const fired = applyNativeEvent(db, event, at, now);
        if (fired) announced.push(fired);
        result.applied += 1;
      } catch (error) {
        // Unknown/old plan references are acknowledged and audited, but cannot
        // be applied to the current SQLite state. Never crash boot on one line.
        result.ignored += 1;
        logger.warn('native-watch', 'event could not be reconciled', { error: String(error) });
      }
    }
  });
  bridge.ackEvents();
  mirrorNativeBudget(db, now);
  if (announced.length > 0) announceSealedEvents(announced);
  return result;
}

function applyNativeEvent(
  db: SqlDatabase,
  event: NativeEvent,
  at: number,
  now: Date,
): FiredSealedEvent | null {
  const questId = typeof event.questId === 'string' ? event.questId : null;
  if (event.type === 'watch_fired') {
    if (questId) return revealNativeInterrupt(db, questId, at);
    if (typeof event.ruleId === 'string') {
      const watchRule = findWatchRule(db, event.ruleId, now);
      if (!watchRule) throw new Error('unknown native watch rule');
      return watchRule.source === 'sealed'
        ? revealNativeSealedEvent(db, watchRule.refId, at, now)
        : applyNativeContingency(db, watchRule.refId, at, now);
    }
    return null;
  }
  if (event.type === 'interrupt_action' && questId) {
    // The action is proof that native delivered the quest, even if its earlier
    // watch_fired line belonged to an older/corrupt file.
    const quest = new QuestsRepo(db).get(questId);
    if (quest?.state === 'sealed') revealNativeInterrupt(db, questId, at);
    if (event.action === 'accepted') acceptInterrupt(db, questId, at);
    else if (event.action === 'declined') declineInterrupt(db, questId, at);
    return null;
  }
  return null;
}

function findWatchRule(db: SqlDatabase, ruleId: string, now: Date): NativeWatchRule | null {
  const today = appDayFor(db, now);
  const active = new PlansRepo(db).activeForDate(today);
  const plan = active ? parseActivePlan(active.planJson) : null;
  return plan ? (rulesForDate(plan, today).find((rule) => rule.id === ruleId) ?? null) : null;
}

function revealNativeSealedEvent(
  db: SqlDatabase,
  authoredEventId: string,
  at: number,
  now: Date,
): FiredSealedEvent {
  const today = appDayFor(db, now);
  const active = new PlansRepo(db).activeForDate(today);
  const plan = active ? parseActivePlan(active.planJson) : null;
  const authored = plan?.sealed.find((event) => event.id === authoredEventId);
  if (!plan || !authored) throw new Error('unknown sealed event in active plan');
  const day = authored.day ?? plan.forDates[0];
  const compiledId = deterministicId(
    'sle',
    plan.planId,
    plan.forDates.length > 1 ? `${day}:${authoredEventId}` : authoredEventId,
  );
  const event = db.first<{
    id: string;
    plan_id: string;
    local_date: string;
    payload_ref: string;
  }>(
    `SELECT id, plan_id, local_date, payload_ref FROM sealed_events
     WHERE id IN (?, ?) AND plan_id = ? AND local_date = ? AND state = 'sealed'`,
    [compiledId, authoredEventId, plan.planId, day],
  );
  if (!event) throw new Error('unknown or already fired sealed event');
  const quest = db.first<{ id: string; title: string; state: string }>(
    'SELECT id, title, state FROM quests WHERE plan_id = ? AND local_date = ? AND local_key = ?',
    [event.plan_id, event.local_date, event.payload_ref],
  );
  db.run("UPDATE sealed_events SET state = 'fired', fired_at = ? WHERE id = ? AND state = 'sealed'", [
    at,
    event.id,
  ]);
  if (quest?.state === 'sealed') {
    db.run("UPDATE quests SET state = 'offered', result_json = ? WHERE id = ?", [
      JSON.stringify({ offeredAt: at, source: 'native' }),
      quest.id,
    ]);
  }
  return {
    eventId: event.id,
    questId: quest?.id ?? null,
    title: quest?.title ?? null,
  };
}

function revealNativeInterrupt(db: SqlDatabase, questId: string, at: number): FiredSealedEvent {
  const quest = new QuestsRepo(db).get(questId);
  if (!quest || quest.kind !== 'interrupt') throw new Error('unknown interrupt quest');
  const event = db.first<{ id: string }>(
    `SELECT id FROM sealed_events
     WHERE plan_id = ? AND local_date = ? AND payload_ref = ? AND type = 'interrupt' AND state = 'sealed'`,
    [quest.plan_id, quest.local_date, quest.local_key],
  );
  if (event) {
    db.run("UPDATE sealed_events SET state = 'fired', fired_at = ? WHERE id = ? AND state = 'sealed'", [
      at,
      event.id,
    ]);
  }
  if (quest.state === 'sealed') {
    db.run("UPDATE quests SET state = 'offered', result_json = ? WHERE id = ? AND state = 'sealed'", [
      JSON.stringify({ offeredAt: at, source: 'native' }),
      questId,
    ]);
  }
  return { eventId: event?.id ?? `native:${questId}`, questId, title: quest.title };
}

function applyNativeContingency(
  db: SqlDatabase,
  ruleId: string,
  at: number,
  now: Date,
): FiredSealedEvent | null {
  const today = appDayFor(db, now);
  const active = new PlansRepo(db).activeForDate(today);
  const plan = active ? parseActivePlan(active.planJson) : null;
  const rule = plan?.rules.find((candidate) => candidate.id === ruleId);
  if (!plan || !active || !rule) throw new Error('unknown contingency rule');
  const action = rule.action;
  if (action.type === 'shrink') {
    applyOverrideToDate(db, today, new Date(at));
    return null;
  }
  if (action.type === 'set_day_type') {
    const updated = { ...plan, dayType: action.dayType };
    db.run('UPDATE plans SET plan_json = ? WHERE id = ?', [JSON.stringify(updated), active.id]);
    return null;
  }
  const quest = db.first<{ id: string; title: string; state: string }>(
    'SELECT id, title, state FROM quests WHERE plan_id = ? AND local_date = ? AND local_key = ?',
    [active.id, today, action.questKey],
  );
  if (!quest) throw new Error('unknown contingency quest');
  if (action.type === 'add_two_min') {
    if (quest.state === 'sealed') {
      db.run("UPDATE quests SET state = 'offered', result_json = ? WHERE id = ?", [
        JSON.stringify({ offeredAt: at, twoMinute: true, source: 'native' }),
        quest.id,
      ]);
    }
  } else if (quest.state === 'sealed') {
    db.run("UPDATE quests SET state = 'offered', result_json = ? WHERE id = ?", [
      JSON.stringify({ offeredAt: at, source: 'native' }),
      quest.id,
    ]);
  }
  return { eventId: ruleId, questId: quest.id, title: quest.title };
}

function mirrorNativeBudget(db: SqlDatabase, now: Date): void {
  const bridge = getWatchBridge();
  let mirror: BudgetMirrorSnapshot | null = null;
  try {
    const raw = bridge.getBudgetMirror();
    if (raw) mirror = JSON.parse(raw) as BudgetMirrorSnapshot;
  } catch {
    return;
  }
  if (!mirror || mirror.date !== appDayFor(db, now)) return;
  if (
    typeof mirror.interruptsFired !== 'number' ||
    typeof mirror.cooldownUntilMs !== 'number' ||
    typeof mirror.extraBudget !== 'number'
  ) {
    return;
  }
  new SettingsRepo(db).set('interrupt_state', {
    date: mirror.date,
    firedCount: Math.max(0, Math.floor(mirror.interruptsFired)),
    cooldownUntil: Math.max(0, mirror.cooldownUntilMs),
    extraBudget: Math.max(0, Math.floor(mirror.extraBudget)),
  });
}

function rulesForDate(plan: Plan, today: string): NativeWatchRule[] {
  const primary = plan.forDates[0];
  const scoped: Plan = {
    ...plan,
    sealed: plan.sealed.filter((event) => (event.day ?? primary) === today),
  };
  // Rule ids are plan-derived, never derived from the nightly run's random
  // seed, so a fresh JS process can reconcile native events after restart.
  return extractWatchRules(scoped, plan.planId);
}

interface InterruptCandidateExport {
  refId: string;
  questId: string;
  title: string;
  rewardLabel: string;
  stakeLabel: string;
}

function interruptCandidates(
  db: SqlDatabase,
  plan: Plan,
  planId: string,
  today: string,
): InterruptCandidateExport[] {
  const primary = plan.forDates[0];
  const out: InterruptCandidateExport[] = [];
  const streak = new ProgressRepo(db).get().streak;
  for (const event of plan.sealed) {
    if (event.type !== 'interrupt' || (event.day ?? primary) !== today) continue;
    const quest = db.first<{ id: string; title: string }>(
      'SELECT id, title FROM quests WHERE plan_id = ? AND local_date = ? AND local_key = ?',
      [planId, today, event.payloadRef],
    );
    if (quest) {
      const detail = loadQuestDetail(db, quest.id);
      const reward = detail
        ? questReward({
            difficulty: detail.difficulty,
            rewardMultiplier: detail.rewardMultiplier,
            streakDays: streak + 1,
          })
        : null;
      const stake = detail
        ? questStake({
            difficulty: detail.difficulty,
            rewardMultiplier: detail.rewardMultiplier,
            stakes: detail.stakes,
          })
        : null;
      out.push({
        refId: event.id,
        questId: quest.id,
        title: quest.title,
        rewardLabel: reward ? `+${reward.xp} xp · +${reward.gold} gold` : '',
        stakeLabel:
          stake && stake.amount > 0
            ? `−${stake.amount} ${stake.kind === 'streak' ? 'streak days' : stake.kind}`
            : '',
      });
    }
  }
  return out;
}

function parseActivePlan(raw: string): Plan | null {
  try {
    const parsed = parsePlan(JSON.parse(raw));
    return parsed.success ? parsed.plan : null;
  } catch {
    return null;
  }
}

function readCategoryOverrides(db: SqlDatabase): Record<string, string> {
  const stored = new SettingsRepo(db).get<unknown>('category_overrides');
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return {};
  const out: Record<string, string> = {};
  for (const [pkg, category] of Object.entries(stored)) {
    if (pkg.length <= 255 && typeof category === 'string' && category.length <= 32) {
      out[pkg] = category;
    }
  }
  return out;
}

const unavailableBridge: WatchBridge = {
  getModuleVersion: () => 0,
  hasUsageAccess: async () => false,
  openUsageAccessSettings: () => undefined,
  getTodayUsageDigest: async () => null,
  getUsageMinutes: async () => ({}),
  syncRules: () => 0,
  syncBudgetMirror: () => undefined,
  getBudgetMirror: () => null,
  drainEvents: () => '',
  ackEvents: () => undefined,
  eventsFilePath: () => '',
  syncCategoryOverrides: () => undefined,
  syncInterruptCandidates: () => undefined,
  setOverlayEnabled: () => undefined,
  setWatcherEnabled: () => undefined,
  startWatcher: () => undefined,
  stopWatcher: () => undefined,
  showInterrupt: () => undefined,
  canUseFullScreenIntent: async () => false,
  openFullScreenIntentSettings: () => undefined,
  canDrawOverlays: async () => false,
  openOverlaySettings: () => undefined,
  isIgnoringBatteryOptimizations: async () => false,
  openBatteryOptimizationSettings: () => undefined,
  canScheduleExactAlarms: async () => false,
  openExactAlarmSettings: () => undefined,
  openAutoStartSettings: () => false,
};
