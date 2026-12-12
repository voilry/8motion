/**
 * Condition evaluator for the sealed-event / contingency rule language
 * (agent.md 10.3). Pure: every external value is injected via ConditionContext.
 *
 *   and/or/not + leaves (time, streaks, states, counts, tags, scroll).
 *
 * Semantics notes:
 * - random_window is true while `now` is inside [from, to). The actual fire
 *   instant inside the window is rolled at compile time (seeded); the leaf
 *   itself is a plain time-window check.
 * - Time windows may wrap past midnight (e.g. 22:00→02:00).
 * - floors_done_before(time) is true when ≥1 floor was cleared before that
 *   wall-clock time today.
 */
import type { Condition, DayType, EpochMs, LocalTime, Mode, QuestState, UserState } from './types';
import { localTimeOf, appDayStartMs } from './clock';

export interface ConditionContext {
  now: Date;
  localTime?: LocalTime;
  dayType: DayType;
  mode: Mode;
  /** Quest states by quest key. */
  questStates: Record<string, QuestState>;
  /** Epoch times at which floors were cleared today (local day of `now`). */
  floorClearsToday?: EpochMs[];
  streak: number;
  idleMinutes: number;
  userState: UserState | null;
  /** Scroll minutes inside the leaf's window, precomputed by the caller. */
  scrollMinutes?: number;
  /** Tags extracted from today's text by the on-device tagger. */
  tags?: string[];
  /** Quests completed so far today. */
  completedToday: number;
}

const minutesOf = (t: LocalTime): number => {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
};

/** Wrapping-aware "t in [from, to)" check for local times. */
export function timeInWindow(t: LocalTime, from: LocalTime, to: LocalTime): boolean {
  const cur = minutesOf(t);
  const f = minutesOf(from);
  const e = minutesOf(to);
  if (f === e) return false;
  if (f < e) return cur >= f && cur < e;
  return cur >= f || cur < e; // wraps midnight
}

export function evaluateCondition(cond: Condition, ctx: ConditionContext): boolean {
  if ('kind' in cond) {
    switch (cond.kind) {
      case 'all':
        return cond.children.every((c) => evaluateCondition(c, ctx));
      case 'any':
        return cond.children.some((c) => evaluateCondition(c, ctx));
      case 'not':
        return !evaluateCondition(cond.child, ctx);
    }
  }

  const now = ctx.now;
  const time = ctx.localTime ?? localTimeOf(now);

  switch (cond.leaf) {
    case 'time_between':
      return timeInWindow(time, cond.from, cond.to);
    case 'random_window':
      return timeInWindow(time, cond.from, cond.to);
    case 'quest_state':
      return ctx.questStates[cond.questId] === cond.state;
    case 'floors_done_before': {
      const dayStart = appDayStartMs(
        `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`,
        0,
      );
      const cutoff = dayStart + minutesOf(cond.time) * 60_000;
      return (ctx.floorClearsToday ?? []).some((t) => t <= cutoff);
    }
    case 'streak_gte':
      return ctx.streak >= cond.n;
    case 'day_type_is':
      return ctx.dayType === cond.dayType;
    case 'idle_minutes_gte':
      return ctx.idleMinutes >= cond.n;
    case 'user_state_in':
      return ctx.userState != null && cond.states.includes(ctx.userState);
    case 'scroll_minutes_gte':
      return (ctx.scrollMinutes ?? 0) >= cond.n;
    case 'completed_count_gte':
      return ctx.completedToday >= cond.n;
    case 'tag_present':
      return (ctx.tags ?? []).includes(cond.tag);
    case 'mode_is':
      return ctx.mode === cond.mode;
    default: {
      // Exhaustiveness guard: unknown leaves fail closed.
      const neverLeaf: never = cond;
      return false && neverLeaf;
    }
  }
}
