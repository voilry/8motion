import { freshTestDb } from '../data/testUtils';
import { PlansRepo } from '../data/repositories/plans';
import { QuestsRepo } from '../data/repositories/quests';
import { SettingsRepo } from '../data/repositories/settings';
import { ProgressRepo } from '../data/repositories/progress';
import { LedgerRepo } from '../data/repositories/ledger';
import { compilePlan, type CompiledPlan } from '../engine/plan/compile';
import { VALID_PLAN } from '../engine/plan/fixtures';
import type { Plan } from '../engine/types';
import type { SqlDatabase } from '../data/db/driver';
import { BUDGETS } from '../engine/constants';
import { closeDayFor } from './closeDay';
import { completeQuest } from './questActions';
import { acceptInterrupt, declineInterrupt, expireInterrupt } from './interruptFlow';
import { interruptStatus } from './interrupts';
import { drainSystemEvents, setWatchBridge, syncSystemEyes } from './nativeWatch';
import { FakeWatchBridge } from './watchBridgeTestkit';

const DATE = '2026-03-16';
const NOW = new Date(2026, 2, 16, 12, 0, 0);
const AT = NOW.getTime();

function seed(
  db: SqlDatabase,
  mutate?: (plan: Plan) => void,
): { plan: Plan; compiled: CompiledPlan; questId: string } {
  const plan = JSON.parse(JSON.stringify(VALID_PLAN)) as Plan;
  plan.forDates = [DATE];
  const base = plan.quests[0]!;
  plan.quests.push({
    ...base,
    key: 'interrupt-1',
    kind: 'interrupt',
    title: 'Stand and reset',
    objective: 'Stand for twenty squats',
    target: { value: 20, unit: 'squats' },
    timer: { type: 'start_within', minutes: 10 },
    difficulty: 3,
    rewardMultiplier: 1,
    stakes: { kind: 'xp', level: 1 },
    verification: { kind: 'self' },
  });
  plan.sealed = [
    {
      id: 'interrupt-scroll',
      type: 'interrupt',
      payloadRef: 'interrupt-1',
      condition: {
        leaf: 'scroll_minutes_gte',
        n: 20,
        windowMin: 30,
        categories: ['social', 'video'],
      },
      window: { start: '08:00', end: '23:00' },
      maxFires: 1,
    },
  ];
  mutate?.(plan);
  const compiled = compilePlan(plan);
  new PlansRepo(db).insertCompiled(plan, compiled);
  return { plan, compiled, questId: compiled.quests.find((q) => q.key === 'interrupt-1')!.id };
}

function mirror(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    date: DATE,
    interruptsFired: 1,
    capPerDay: BUDGETS.interruptsPerDay,
    cooldownUntilMs: AT + 45 * 60_000,
    quietStart: '22:00',
    quietEnd: '07:00',
    overrideActive: false,
    extraBudget: 0,
    dayBoundaryHour: 4,
    ...overrides,
  });
}

function nativeLine(event: Record<string, unknown>): string {
  return `${JSON.stringify(event)}\n`;
}

describe('system-eyes bridge', () => {
  let bridge: FakeWatchBridge;
  beforeEach(() => {
    bridge = new FakeWatchBridge();
    setWatchBridge(bridge);
  });
  afterEach(() => setWatchBridge(null));

  it('exports stable rules/candidates and starts only with opt-in and access', async () => {
    const db = freshTestDb();
    const { questId } = seed(db);
    new SettingsRepo(db).set('usage_signals', true);

    const result = await syncSystemEyes(db, NOW);
    expect(result).toEqual({ available: true, running: true, ruleCount: 1 });
    expect(bridge.startCalls).toBe(1);
    const rules = JSON.parse(bridge.rulesJson) as Record<string, unknown>[];
    expect(rules[0]).toMatchObject({ refId: 'interrupt-scroll', nativeEligible: true });
    expect(JSON.parse(bridge.candidatesJson)[0]).toMatchObject({
      refId: 'interrupt-scroll',
      questId,
      title: 'Stand and reset',
    });
    expect(JSON.parse(bridge.budgetMirror!)).toMatchObject({ date: DATE, dayBoundaryHour: 4 });

    bridge.usageAccess = false;
    expect((await syncSystemEyes(db, NOW)).running).toBe(false);
    expect(bridge.watcherEnabled).toBe(false);
    expect(bridge.stopCalls).toBe(1);
  });

  it('reconciles a native reveal before acknowledgement and mirrors the budget', () => {
    const db = freshTestDb();
    const { compiled, questId } = seed(db);
    const ruleId = compiled.watchRules[0]!.id;
    bridge.rawEvents = nativeLine({ type: 'watch_fired', questId, ruleId, at: AT });
    bridge.budgetMirror = mirror();
    bridge.ackEvents = () => {
      // SQLite must be visible before the draining file is acknowledged.
      expect(new QuestsRepo(db).get(questId)!.state).toBe('offered');
      bridge.ackCalls += 1;
      bridge.rawEvents = '';
    };

    const result = drainSystemEvents(db, NOW);
    expect(result).toMatchObject({ lines: 1, applied: 1, duplicates: 0, ignored: 0 });
    expect(bridge.ackCalls).toBe(1);
    const quest = new QuestsRepo(db).get(questId)!;
    expect(quest.state).toBe('offered');
    expect(JSON.parse(quest.result_json!)).toMatchObject({ offeredAt: AT, source: 'native' });
    expect(interruptStatus(db, NOW)).toMatchObject({ firedCount: 1, cooldownUntil: AT + 45 * 60_000 });
  });

  it('replays an unacknowledged batch without applying it twice', () => {
    const db = freshTestDb();
    const { compiled, questId } = seed(db);
    bridge.rawEvents = nativeLine({
      type: 'watch_fired',
      questId,
      ruleId: compiled.watchRules[0]!.id,
      at: AT,
    });
    bridge.budgetMirror = mirror();
    bridge.ackEvents = () => {
      bridge.ackCalls += 1; // deliberately retain rawEvents to force replay
    };

    expect(drainSystemEvents(db, NOW).applied).toBe(1);
    expect(drainSystemEvents(db, NOW)).toMatchObject({ applied: 0, duplicates: 1 });
    expect(db.first<{ n: number }>("SELECT COUNT(*) AS n FROM event_log WHERE type = 'native_watch_event'")!.n).toBe(1);
  });

  it('applies an accepted action made while JS was dead and pays only at close', () => {
    const db = freshTestDb();
    const { compiled, questId } = seed(db);
    const acceptedAt = AT + 60_000;
    bridge.rawEvents =
      nativeLine({ type: 'watch_fired', questId, ruleId: compiled.watchRules[0]!.id, at: AT }) +
      nativeLine({ type: 'interrupt_action', questId, action: 'accepted', at: acceptedAt });
    bridge.budgetMirror = mirror({ cooldownUntilMs: acceptedAt + 45 * 60_000 });

    expect(drainSystemEvents(db, NOW).applied).toBe(2);
    const started = new QuestsRepo(db).get(questId)!;
    expect(started.state).toBe('in_progress');
    expect(started.started_at).toBe(acceptedAt);
    expect(interruptStatus(db, NOW).cooldownUntil).toBe(acceptedAt + 45 * 60_000);
    expect(completeQuest(db, questId, acceptedAt + 1000).ok).toBe(true);
    const close = closeDayFor(db, DATE, { now: acceptedAt + 2000, rng: () => 0.5 });
    expect(close.xpEarned).toBeGreaterThan(0);
  });

  it('applies a declined action with the 90-minute cooldown', () => {
    const db = freshTestDb();
    const { compiled, questId } = seed(db);
    const declinedAt = AT + 60_000;
    bridge.rawEvents =
      nativeLine({ type: 'watch_fired', questId, ruleId: compiled.watchRules[0]!.id, at: AT }) +
      nativeLine({ type: 'interrupt_action', questId, action: 'declined', at: declinedAt });
    bridge.budgetMirror = mirror({ cooldownUntilMs: declinedAt + 90 * 60_000 });

    drainSystemEvents(db, NOW);
    expect(new QuestsRepo(db).get(questId)!.state).toBe('declined');
    expect(interruptStatus(db, NOW).cooldownUntil).toBe(declinedAt + 90 * 60_000);
  });

  it('reconciles a native contingency rule by its plan-authored id', () => {
    const db = freshTestDb();
    const { compiled } = seed(db, (plan) => {
      plan.sealed.push({
        id: 'hidden-gate',
        type: 'hidden_quest',
        payloadRef: 'boss-1',
        condition: { leaf: 'floors_done_before', time: '15:00' },
        window: { start: '08:00', end: '23:00' },
        maxFires: 1,
      });
      plan.rules.push({
        id: 'rule-scroll',
        condition: { leaf: 'scroll_minutes_gte', n: 5, windowMin: 15, categories: ['social'] },
        action: { type: 'reveal', questKey: 'boss-1' },
      });
    });
    const bossId = compiled.quests.find((q) => q.key === 'boss-1')!.id;
    const rule = compiled.watchRules.find((candidate) => candidate.refId === 'rule-scroll')!;
    bridge.rawEvents = nativeLine({ type: 'watch_fired', ruleId: rule.id, at: AT });

    expect(drainSystemEvents(db, NOW).applied).toBe(1);
    expect(new QuestsRepo(db).get(bossId)!.state).toBe('offered');
  });

  it('maps a watch id back to a non-interrupt sealed quest', () => {
    const db = freshTestDb();
    const { compiled } = seed(db, (plan) => {
      plan.sealed.push({
        id: 'hidden-scroll',
        type: 'hidden_quest',
        payloadRef: 'boss-1',
        condition: { leaf: 'scroll_minutes_gte', n: 5, windowMin: 15, categories: ['social'] },
        window: { start: '08:00', end: '23:00' },
        maxFires: 1,
      });
    });
    const bossId = compiled.quests.find((q) => q.key === 'boss-1')!.id;
    const rule = compiled.watchRules.find((candidate) => candidate.refId === 'hidden-scroll')!;
    bridge.rawEvents = nativeLine({ type: 'watch_fired', ruleId: rule.id, at: AT });

    expect(drainSystemEvents(db, NOW).applied).toBe(1);
    expect(new QuestsRepo(db).get(bossId)!.state).toBe('offered');
  });
});

describe('interrupt outcomes', () => {
  beforeEach(() => setWatchBridge(new FakeWatchBridge()));
  afterEach(() => setWatchBridge(null));

  it('accepts, declines and expires through the quest state machine', () => {
    const acceptedDb = freshTestDb();
    const accepted = seed(acceptedDb);
    // Sealed content cannot be accepted before native/JS delivery.
    expect(acceptInterrupt(acceptedDb, accepted.questId, AT).ok).toBe(false);
    new QuestsRepo(acceptedDb).setState(accepted.questId, 'offered', {
      resultJson: JSON.stringify({ offeredAt: AT }),
    });
    expect(acceptInterrupt(acceptedDb, accepted.questId, AT + 1000).ok).toBe(true);
    expect(new QuestsRepo(acceptedDb).get(accepted.questId)!.state).toBe('in_progress');

    const declinedDb = freshTestDb();
    const declined = seed(declinedDb);
    new QuestsRepo(declinedDb).setState(declined.questId, 'offered', {
      resultJson: JSON.stringify({ offeredAt: AT }),
    });
    expect(declineInterrupt(declinedDb, declined.questId, AT + 1000).ok).toBe(true);
    expect(new QuestsRepo(declinedDb).get(declined.questId)!.state).toBe('declined');
    new ProgressRepo(declinedDb).patch({ totalBankedXp: 100 });
    closeDayFor(declinedDb, DATE, { now: AT + 2000, rng: () => 0.5 });
    expect(
      new LedgerRepo(declinedDb).list().find(
        (entry) => entry.reason === 'quest_stake' && entry.refId === declined.questId,
      ),
    ).toMatchObject({ currency: 'xp', amount: -9 });

    const expiredDb = freshTestDb();
    const expired = seed(expiredDb);
    new QuestsRepo(expiredDb).setState(expired.questId, 'offered', {
      resultJson: JSON.stringify({ offeredAt: AT }),
    });
    expect(acceptInterrupt(expiredDb, expired.questId, AT + 11 * 60_000)).toMatchObject({
      ok: false,
      reason: 'expired',
    });
    expect(expireInterrupt(expiredDb, expired.questId, AT + 11 * 60_000).ok).toBe(true);
    expect(new QuestsRepo(expiredDb).get(expired.questId)!.state).toBe('expired');
  });
});
