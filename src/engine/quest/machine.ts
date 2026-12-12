/**
 * Quest state machine and timers (agent.md 9.2).
 *
 *   sealed ──offer──▶ offered ──accept──▶ accepted ──start──▶ in_progress
 *                        │                  │                   │
 *                 decline│   reroll│       │start               ├─complete─▶ completed
 *                        ▼          ▼       ▼                   └─partial──▶ partial
 *                    declined   rerolled  in_progress
 *
 *  offered / accepted / in_progress ──timer up or day closed──▶ expired
 *
 * Timers are computed from stored timestamps only (never from setInterval),
 * and pause during quiet hours by counting only awake minutes.
 */
import type { EpochMs, LocalTime, QuestState, QuestTimer } from '../types';
import { isQuietHours } from '../clock';

export type QuestEventType =
  | 'offer'
  | 'accept'
  | 'start'
  | 'complete'
  | 'partial'
  | 'decline'
  | 'reroll'
  | 'expire';

export class IllegalQuestTransition extends Error {
  constructor(
    public readonly from: QuestState,
    public readonly event: QuestEventType,
  ) {
    super(`Illegal quest transition: ${from} + ${event}`);
    this.name = 'IllegalQuestTransition';
  }
}

const TRANSITIONS: Readonly<Record<QuestState, Partial<Record<QuestEventType, QuestState>>>> = {
  sealed: { offer: 'offered' },
  offered: { accept: 'accepted', decline: 'declined', reroll: 'rerolled', expire: 'expired' },
  accepted: { start: 'in_progress', expire: 'expired' },
  in_progress: { complete: 'completed', partial: 'partial', expire: 'expired' },
  completed: {},
  partial: {},
  declined: {},
  expired: {},
  rerolled: {},
};

export function transitionQuest(state: QuestState, event: QuestEventType): QuestState {
  const next = TRANSITIONS[state][event];
  if (!next) throw new IllegalQuestTransition(state, event);
  return next;
}

export function canTransitionQuest(state: QuestState, event: QuestEventType): boolean {
  return TRANSITIONS[state][event] !== undefined;
}

/** Expire any quest still open at day close (agent.md 9.1/9.2). */
export function expireOpenQuests(states: readonly QuestState[]): QuestState[] {
  return states.map((s) =>
    s === 'offered' || s === 'accepted' || s === 'in_progress' ? 'expired' : s,
  );
}

// ---------------------------------------------------------------------------
// Timers
// ---------------------------------------------------------------------------

export interface QuietHours {
  start: LocalTime;
  end: LocalTime;
}

/**
 * Add `minutes` of *awake* time to `startMs`, skipping quiet-hour windows.
 * Minute stepping keeps this exact across DST changes.
 */
export function addAwakeMinutes(startMs: EpochMs, minutes: number, quiet?: QuietHours): EpochMs {
  if (!quiet) return startMs + minutes * 60_000;
  let remainingMs = minutes * 60_000;
  let t = startMs;
  // Safety bound: never loop more than a fortnight of minutes.
  const maxIterations = 14 * 24 * 60;
  let iterations = 0;
  while (remainingMs > 0) {
    if (++iterations > maxIterations) break;
    if (isQuietHours(new Date(t), quiet.start, quiet.end)) {
      t += 60_000;
      continue;
    }
    const step = Math.min(remainingMs, 60_000);
    t += step;
    remainingMs -= step;
  }
  return t;
}

export interface TimerContext {
  timer: QuestTimer;
  /** When the quest was offered (required for start_within). */
  offeredAt?: EpochMs;
  /** When the quest was started (required for finish_by with minutes). */
  startedAt?: EpochMs;
  /** For finish_by with atClockTime: the local date the deadline falls on. */
  clockDate?: Date;
  quiet?: QuietHours;
}

/** Absolute deadline for the timer, or null when not yet determinable. */
export function questDeadline(ctx: TimerContext): EpochMs | null {
  const { timer } = ctx;
  if (timer.type === 'start_within') {
    if (ctx.offeredAt == null || timer.minutes == null) return null;
    return addAwakeMinutes(ctx.offeredAt, timer.minutes, ctx.quiet);
  }
  // finish_by
  if (timer.atClockTime) {
    const [h, m] = timer.atClockTime.split(':').map(Number);
    const base = ctx.clockDate ?? new Date();
    const d = new Date(base);
    d.setHours(h, m, 0, 0);
    return d.getTime();
  }
  if (ctx.startedAt != null && timer.minutes != null) {
    return addAwakeMinutes(ctx.startedAt, timer.minutes, ctx.quiet);
  }
  return null;
}

/** Milliseconds remaining (>= 0), or null when the deadline can't be computed. */
export function questTimeLeftMs(ctx: TimerContext & { now: EpochMs }): number | null {
  const deadline = questDeadline(ctx);
  if (deadline == null) return null;
  return Math.max(0, deadline - ctx.now);
}

/** True when the quest's timer has elapsed (and it is still open). */
export function isQuestExpired(state: QuestState, deadline: EpochMs | null, now: EpochMs): boolean {
  if (deadline == null) return false;
  if (state !== 'offered' && state !== 'accepted' && state !== 'in_progress') return false;
  return now > deadline;
}
