/**
 * Plan compiler (agent.md 10.4). Turns a validated plan into storage-ready
 * rows plus the native watch-rule export.
 *
 * Guarantees:
 * - Deterministic: identical (plan, now, seed) → identical output, byte for
 *   byte. Ids are derived from the plan id + item key, never random.
 * - Pure: no I/O, no clock reads. Persisting is Phase 3's job.
 * - Sealed events get a fire instant only when they ride a random_window
 *   leaf; everything else fires when its condition becomes true (evaluated
 *   at runtime by the sealed-event engine).
 */
import type { Condition, LocalDate, Plan, PlannedQuest, SealedEvent } from '../types';
import { parsePlan } from './schema';
import { deterministicId, rngFromString, rollInt } from '../rng';

export interface CompiledQuest extends PlannedQuest {
  id: string;
  day: LocalDate;
  dungeonId: string | null;
  floorIndex: number | null;
  isBoss: boolean;
  state: 'sealed' | 'offered';
}

export interface CompiledDungeon {
  id: string;
  key: string;
  day: LocalDate;
  name: string;
  rank: string;
  theme: string;
  floors: number;
  state: 'discovered';
  rewardIntent: string;
}

export interface CompiledSealedEvent {
  id: string;
  planId: string;
  day: LocalDate;
  type: SealedEvent['type'];
  payloadRef: string;
  condition: Condition;
  window: { start: string; end: string };
  maxFires: number;
  /** Rolled fire instant for random_window events; null = fire on condition. */
  fireAt: number | null;
  state: 'sealed';
}

export interface WatchRule {
  id: string;
  source: 'sealed' | 'rule';
  refId: string;
  kind: 'scroll_minutes_gte';
  params: { minutes: number; windowMin: number; categories: string[] };
  /** Only a standalone scroll leaf is safe to evaluate natively. */
  nativeEligible: boolean;
  /** Authored sealed-event wall-clock window; contingency rules have none. */
  window: { start: string; end: string } | null;
}

export interface CompiledPlan {
  planId: string;
  days: LocalDate[];
  dungeons: CompiledDungeon[];
  quests: CompiledQuest[];
  sealedEvents: CompiledSealedEvent[];
  questions: Array<{ id: string; key: string; day: LocalDate; state: 'pending' }>;
  watchRules: WatchRule[];
  /** Determinism digest: changes iff output changes. */
  fingerprint: string;
}

export class CompileError extends Error {
  constructor(
    message: string,
    public readonly problems: string[],
  ) {
    super(message);
    this.name = 'CompileError';
  }
}

export interface CompileOptions {
  now?: number;
  seed?: string;
}

const minutesOf = (t: string): number => {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
};

/** Walk a condition tree; collect leaves matching a predicate. */
function collectLeaves(cond: Condition, out: Condition[] = []): Condition[] {
  if ('kind' in cond) {
    if (cond.kind === 'not') collectLeaves(cond.child, out);
    else cond.children.forEach((c) => collectLeaves(c, out));
    return out;
  }
  out.push(cond);
  return out;
}

function watchRulesFor(
  cond: Condition,
  source: 'sealed' | 'rule',
  refId: string,
  seedBase: string,
  window: { start: string; end: string } | null,
): WatchRule[] {
  const rules: WatchRule[] = [];
  const nativeEligible = 'leaf' in cond && cond.leaf === 'scroll_minutes_gte';
  for (const leaf of collectLeaves(cond)) {
    if ('leaf' in leaf && leaf.leaf === 'scroll_minutes_gte') {
      rules.push({
        id: deterministicId('watch', seedBase, refId, 'scroll'),
        source,
        refId,
        kind: 'scroll_minutes_gte',
        params: { minutes: leaf.n, windowMin: leaf.windowMin, categories: leaf.categories },
        nativeEligible,
        window,
      });
    }
  }
  return rules;
}

/** Roll a fire instant uniformly inside the event window on each plan day. */
function rollFireInstant(ev: SealedEvent, days: LocalDate[], seed: string): number | null {
  const isRandom = 'leaf' in ev.condition && ev.condition.leaf === 'random_window';
  if (!isRandom) return null;
  const rng = rngFromString(`${seed}:${ev.id}`);
  // Pick a day, then a minute inside its window (windows may wrap midnight:
  // treat end <= start as crossing into the next day).
  const day = days[rollInt(rng, 0, days.length - 1)];
  const startMin = minutesOf(ev.window.start);
  let endMin = minutesOf(ev.window.end);
  if (endMin <= startMin) endMin += 24 * 60;
  const span = Math.max(1, endMin - startMin);
  const offsetMin = startMin + rollInt(rng, 0, span - 1);
  const [y, m, d] = day.split('-').map(Number);
  const base = new Date(y, m - 1, d, 0, 0, 0, 0).getTime();
  return base + offsetMin * 60_000;
}

/** Scroll-threshold rules across sealed events and contingency rules (T8.4). */
export function extractWatchRules(plan: Plan, seed: string): WatchRule[] {
  return [
    ...plan.sealed.flatMap((ev) => watchRulesFor(ev.condition, 'sealed', ev.id, seed, ev.window)),
    ...plan.rules.flatMap((rule) => watchRulesFor(rule.condition, 'rule', rule.id, seed, null)),
  ];
}

export function compilePlan(input: unknown, opts: CompileOptions = {}): CompiledPlan {
  const parsed = parsePlan(input);
  if (!parsed.success) {
    throw new CompileError(
      'Plan failed schema validation',
      parsed.issues.map((i) => `${i.path}: ${i.message}`),
    );
  }
  const plan = parsed.plan;
  const seed = opts.seed ?? plan.planId;

  // Referential integrity: sealed payloads and rules must reference known keys.
  const questKeys = new Set<string>([
    ...plan.quests.map((q) => q.key),
    ...plan.dungeons.flatMap((d) => [...d.floors, d.bossFloor].map((q) => q.key)),
  ]);
  const questionKeys = new Set(plan.questions.map((q) => q.key));
  const problems: string[] = [];
  for (const ev of plan.sealed) {
    const known =
      ev.type === 'question' ? questionKeys.has(ev.payloadRef) : questKeys.has(ev.payloadRef);
    if (!known)
      problems.push(
        `sealed event ${ev.id} references unknown ${ev.type === 'question' ? 'question' : 'quest'} "${ev.payloadRef}"`,
      );
  }
  for (const rule of plan.rules) {
    if (
      (rule.action.type === 'reveal' || rule.action.type === 'add_two_min') &&
      !questKeys.has(rule.action.questKey)
    ) {
      problems.push(`rule ${rule.id} references unknown quest "${rule.action.questKey}"`);
    }
  }
  if (problems.length > 0) throw new CompileError('Plan failed reference checks', problems);

  const id = (prefix: string, key: string) => deterministicId(prefix, plan.planId, key);
  const primaryDay = plan.forDates[0];
  const multiDay = plan.forDates.length > 1;
  // Existing one-day ids stay stable. Day prefixes prevent collisions when a
  // two-day script intentionally reuses local keys on its second day.
  const dungeonId = (key: string, day: LocalDate) => id('dng', multiDay ? `${day}:${key}` : key);

  const dungeons: CompiledDungeon[] = plan.dungeons.map((d) => {
    const day = d.day ?? primaryDay;
    return {
      id: dungeonId(d.key, day),
      key: d.key,
      day,
      name: d.name,
      rank: d.rank,
      theme: d.theme,
      floors: d.floors.length + 1,
      state: 'discovered',
      rewardIntent: d.rewardIntent,
    };
  });

  const sealedPayloadKeys = new Set(plan.sealed.map((s) => s.payloadRef));
  const questBase = (
    q: Plan['quests'][number],
    day: LocalDate,
    dungeonId: string | null,
    floorIndex: number | null,
    isBoss: boolean,
  ) => ({
    ...q,
    id: id('qst', `${day}:${q.key}`),
    day,
    dungeonId,
    floorIndex,
    isBoss,
    state: (sealedPayloadKeys.has(q.key) || q.kind === 'hidden' || q.kind === 'interrupt'
      ? 'sealed'
      : 'offered') as 'sealed' | 'offered',
  });

  const quests: CompiledQuest[] = [
    ...plan.dungeons.flatMap((d) => {
      const day = d.day ?? primaryDay;
      const did = dungeonId(d.key, day);
      const floors = d.floors.map((q, i) => questBase(q, day, did, i, false));
      return [...floors, questBase(d.bossFloor, day, did, d.floors.length, true)];
    }),
    ...plan.quests.map((q) => questBase(q, q.day ?? primaryDay, null, null, false)),
  ];

  const sealedEvents: CompiledSealedEvent[] = plan.sealed.map((ev) => {
    const day = ev.day ?? primaryDay;
    return {
      id: id('sle', multiDay ? `${day}:${ev.id}` : ev.id),
      planId: plan.planId,
      day,
      type: ev.type,
      payloadRef: ev.payloadRef,
      condition: ev.condition,
      window: ev.window,
      maxFires: ev.maxFires,
      fireAt: rollFireInstant(ev, [day], seed),
      state: 'sealed',
    };
  });

  const questions = plan.questions.map((q) => {
    const day = q.day ?? primaryDay;
    return {
      id: id('qst', multiDay ? `${day}:${q.key}` : q.key),
      key: q.key,
      day,
      state: 'pending' as const,
    };
  });

  // Watch ids must survive a fresh JS process; timing rolls still use `seed`.
  const watchRules: WatchRule[] = extractWatchRules(plan, plan.planId);

  const fingerprint = [
    plan.planId,
    ...quests.map((q) => q.id),
    ...sealedEvents.map((s) => `${s.id}:${s.fireAt ?? 'cond'}`),
  ].join('|');

  return {
    planId: plan.planId,
    days: [...plan.forDates],
    dungeons,
    quests,
    sealedEvents,
    questions,
    watchRules,
    fingerprint,
  };
}
