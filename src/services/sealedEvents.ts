/**
 * Sealed content runtime (agent.md T5.7).
 *
 * Sealed quests/events sit inert in the DB until their condition holds.
 * This module evaluates pending events and, when one fires, flips its target
 * quest from sealed → offered inside one transaction. Callers show the
 * reveal UI; quests only become playable after firing.
 *
 * Evaluation points: boot, app foreground, quest completion, and a slow poll
 * while a screen is focused. Conditions that need live
 * signals the app doesn't have yet (scroll minutes, idle detection) simply
 * never match — they under-fire, never misfire.
 */
import type { SqlDatabase } from '../data/db/driver';
import { withTransaction } from '../data/db/driver';
import { evaluateCondition } from '../engine/conditions';
import { appDayOf, appDayStartMs, localTimeOf } from '../engine/clock';
import type { Condition, DayType, QuestState } from '../engine/types';
import { ProgressRepo } from '../data/repositories/progress';
import { PlansRepo } from '../data/repositories/plans';
import { parsePlan } from '../engine/plan/schema';
import { activeOverride } from './overrides';
import { canFireInterrupt, recordInterruptFired } from './interrupts';
import { shouldFireGameyEvent } from '../engine/world/taper';
import { rngFromString } from '../engine/rng';
import { recentNoteTags } from '../intelligence/indexing';

export interface FiredSealedEvent {
  eventId: string;
  questId: string | null;
  title: string | null;
}

// Any evaluation point (boot, foreground, focus, completion) can fire an
// event; subscribers (the root layout) announce it regardless of the caller.
type SealedListener = (fired: FiredSealedEvent[]) => void;
const listeners = new Set<SealedListener>();

export function subscribeSealedEvents(listener: SealedListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Native drain and in-process evaluation announce through the same queue. */
export function announceSealedEvents(fired: FiredSealedEvent[]): void {
  if (fired.length === 0) return;
  for (const listener of listeners) listener(fired);
}

const DEFAULT_BOUNDARY = 4;

export function evaluateSealedEvents(
  db: SqlDatabase,
  now: Date = new Date(),
  boundaryHour: number = DEFAULT_BOUNDARY,
): FiredSealedEvent[] {
  const today = appDayOf(now, boundaryHour);
  const nowMs = now.getTime();
  const dayStart = appDayStartMs(today, boundaryHour);
  if (activeOverride(db, now)) return [];

  // A future plan must not leak early, and an old plan must not fire after its
  // day. All conditions below are evaluated against today's one active plan.
  const activePlan = new PlansRepo(db).activeForDate(today);
  if (!activePlan) return [];
  let dayType: DayType = 'normal';
  try {
    const parsed = parsePlan(JSON.parse(activePlan.planJson));
    if (parsed.success) dayType = parsed.plan.dayType;
  } catch {
    // Under-fire malformed content; never block the rest of the app.
  }

  const pending = db.all<{
    id: string;
    plan_id: string;
    type: string;
    payload_ref: string;
    condition_json: string;
    window_start: string | null;
    window_end: string | null;
    fire_at: number | null;
  }>(
    `SELECT id, plan_id, type, payload_ref, condition_json, window_start, window_end, fire_at
     FROM sealed_events WHERE state = 'sealed' AND plan_id = ? AND local_date = ?`,
    [activePlan.id, today],
  );
  if (pending.length === 0) return [];

  const progress = new ProgressRepo(db).get();

  // Quest states keyed by plan-local key, cached per plan.
  const questStateCache = new Map<string, Record<string, QuestState>>();
  const questStatesFor = (planId: string): Record<string, QuestState> => {
    let cached = questStateCache.get(planId);
    if (!cached) {
      const rows = db.all<{ local_key: string; state: string }>(
        `SELECT local_key, state FROM quests WHERE plan_id = ? AND local_date = ?`,
        [planId, today],
      );
      cached = Object.fromEntries(rows.map((r) => [r.local_key, r.state as QuestState]));
      questStateCache.set(planId, cached);
    }
    return cached;
  };

  const clearedRows = db.all<{ ended_at: number }>(
    `SELECT ended_at FROM quests
     WHERE plan_id = ? AND local_date = ?
       AND state IN ('completed', 'partial') AND ended_at >= ?`,
    [activePlan.id, today, dayStart],
  );
  const completedToday = clearedRows.length;

  const fired: FiredSealedEvent[] = [];
  for (const ev of pending) {
    // random_window events have a seeded instant inside their authored window.
    // Do not fire early, on another plan day, or late on a later plan day.
    if (
      ev.fire_at != null &&
      (nowMs < ev.fire_at || appDayOf(new Date(ev.fire_at), boundaryHour) !== today)
    ) {
      continue;
    }
    let condition: Condition;
    try {
      condition = JSON.parse(ev.condition_json) as Condition;
    } catch {
      continue;
    }
    const time = localTimeOf(now);
    if (ev.window_start && ev.window_end && !timeInWindow(time, ev.window_start, ev.window_end)) {
      continue;
    }
    const holds = evaluateCondition(condition, {
      now,
      localTime: time,
      dayType,
      mode: progress.mode,
      questStates: questStatesFor(ev.plan_id),
      floorClearsToday: clearedRows.map((r) => r.ended_at),
      streak: progress.streak,
      idleMinutes: 0,
      userState: null,
      tags: recentNoteTags(db, today),
      completedToday,
    });
    if (!holds) continue;
    // Interrupts share a per-day cap and cooldown (T7.5).
    if (ev.type === 'interrupt' && !canFireInterrupt(db, now)) continue;
    // Taper (T7.9): surprises and hidden reveals fire with probability = the
    // phase's gamey weight. One deterministic draw per event per day, so a
    // poll loop never re-rolls the odds.
    if (
      (ev.type === 'random_event' || ev.type === 'hidden_quest') &&
      !shouldFireGameyEvent(rngFromString(`taper:${ev.id}:${today}`), progress.worldPhase)
    ) {
      continue;
    }

    const result = withTransaction(db, () => {
      db.run(
        `UPDATE sealed_events SET state = 'fired', fired_at = ? WHERE id = ? AND state = 'sealed'`,
        [nowMs, ev.id],
      );
      // Flip the payload quest from sealed → offered.
      const quest = db.first<{ id: string; title: string }>(
        `SELECT q.id, q.title FROM quests q
         WHERE q.plan_id = ? AND q.local_key = ? AND q.local_date = ? AND q.state = 'sealed'`,
        [ev.plan_id, ev.payload_ref, today],
      );
      if (quest) {
        db.run(`UPDATE quests SET state = 'offered', result_json = ? WHERE id = ?`, [
          JSON.stringify({ offeredAt: nowMs, source: 'js' }),
          quest.id,
        ]);
      }
      if (ev.type === 'interrupt') recordInterruptFired(db, now);
      return quest ?? null;
    });

    fired.push({
      eventId: ev.id,
      questId: result?.id ?? null,
      title: result?.title ?? null,
    });
  }
  announceSealedEvents(fired);
  return fired;
}

/** Wrapping-aware HH:mm window check (mirrors the engine's, kept local to avoid a cycle). */
function timeInWindow(t: string, from: string, to: string): boolean {
  const mins = (s: string) => {
    const [h, m] = s.split(':').map(Number);
    return (h ?? 0) * 60 + (m ?? 0);
  };
  const cur = mins(t);
  const f = mins(from);
  const e = mins(to);
  if (f === e) return false;
  return f < e ? cur >= f && cur < e : cur >= f || cur < e;
}
