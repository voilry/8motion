import {
  addAwakeMinutes,
  canTransitionQuest,
  expireOpenQuests,
  isQuestExpired,
  questDeadline,
  questTimeLeftMs,
  transitionQuest,
  IllegalQuestTransition,
  type QuietHours,
} from './machine';
import type { QuestState } from '../types';

const ALL_STATES: QuestState[] = [
  'sealed', 'offered', 'accepted', 'in_progress',
  'completed', 'partial', 'declined', 'expired', 'rerolled',
];

const LEGAL: Array<[QuestState, Parameters<typeof transitionQuest>[1], QuestState]> = [
  ['sealed', 'offer', 'offered'],
  ['offered', 'accept', 'accepted'],
  ['offered', 'decline', 'declined'],
  ['offered', 'reroll', 'rerolled'],
  ['offered', 'expire', 'expired'],
  ['accepted', 'start', 'in_progress'],
  ['accepted', 'expire', 'expired'],
  ['in_progress', 'complete', 'completed'],
  ['in_progress', 'partial', 'partial'],
  ['in_progress', 'expire', 'expired'],
];

describe('transitionQuest', () => {
  it.each(LEGAL)('%s + %s -> %s', (from, event, to) => {
    expect(transitionQuest(from, event)).toBe(to);
    expect(canTransitionQuest(from, event)).toBe(true);
  });

  it('rejects every other combination', () => {
    const legalSet = new Set(LEGAL.map(([f, e]) => `${f}:${e}`));
    const events = ['offer', 'accept', 'start', 'complete', 'partial', 'decline', 'reroll', 'expire'] as const;
    for (const from of ALL_STATES) {
      for (const event of events) {
        if (legalSet.has(`${from}:${event}`)) continue;
        expect(() => transitionQuest(from, event)).toThrow(IllegalQuestTransition);
        expect(canTransitionQuest(from, event)).toBe(false);
      }
    }
  });

  it('completed/partial are terminal', () => {
    for (const s of ['completed', 'partial', 'declined', 'expired', 'rerolled'] as const) {
      for (const e of ['offer', 'accept', 'start', 'complete', 'partial'] as const) {
        expect(canTransitionQuest(s, e)).toBe(false);
      }
    }
  });
});

describe('expireOpenQuests', () => {
  it('expires open quests and leaves the rest alone', () => {
    expect(expireOpenQuests(['offered', 'accepted', 'in_progress', 'completed', 'sealed', 'partial']))
      .toEqual(['expired', 'expired', 'expired', 'completed', 'sealed', 'partial']);
  });
});

describe('timers', () => {
  // 2026-03-15 is a Sunday; America/New_York (pinned by the test script).
  const t0 = new Date(2026, 2, 15, 12, 0, 0).getTime(); // noon

  it('computes start_within deadline from offer time', () => {
    const deadline = questDeadline({ timer: { type: 'start_within', minutes: 30 }, offeredAt: t0 });
    expect(deadline).toBe(t0 + 30 * 60_000);
  });

  it('computes finish_by deadline from start time (minutes)', () => {
    const deadline = questDeadline({ timer: { type: 'finish_by', minutes: 45 }, startedAt: t0 });
    expect(deadline).toBe(t0 + 45 * 60_000);
  });

  it('computes finish_by clock-time deadline on the same day', () => {
    const d = new Date(2026, 2, 15, 8, 0, 0);
    const deadline = questDeadline({ timer: { type: 'finish_by', atClockTime: '18:30' }, clockDate: d });
    expect(new Date(deadline!).getHours()).toBe(18);
    expect(new Date(deadline!).getMinutes()).toBe(30);
  });

  it('pauses start_within timers during quiet hours', () => {
    const quiet: QuietHours = { start: '22:00', end: '07:00' };
    const evening = new Date(2026, 2, 15, 21, 30, 0).getTime();
    // 60 min timer from 21:30: 30 awake minutes (21:30-22:00), then quiet until
    // 07:00, then 30 more awake minutes → 07:30 next day.
    const deadline = addAwakeMinutes(evening, 60, quiet);
    const d = new Date(deadline);
    expect(d.getDate()).toBe(16);
    expect(d.getHours()).toBe(7);
    expect(d.getMinutes()).toBe(30);
  });

  it('counts full duration when quiet hours are never hit', () => {
    const quiet: QuietHours = { start: '22:00', end: '07:00' };
    const deadline = addAwakeMinutes(t0, 120, quiet);
    expect(deadline).toBe(t0 + 120 * 60_000);
  });

  it('handles non-overnight quiet windows', () => {
    const quiet: QuietHours = { start: '13:00', end: '14:00' };
    const morning = new Date(2026, 2, 15, 12, 30, 0).getTime();
    // 90 awake minutes from 12:30: 30 before 13:00, pause 13:00-14:00, 60 after → 15:00
    const deadline = addAwakeMinutes(morning, 90, quiet);
    expect(new Date(deadline).getHours()).toBe(15);
    expect(new Date(deadline).getMinutes()).toBe(0);
  });

  it('questTimeLeftMs floors at zero', () => {
    const deadline = questDeadline({ timer: { type: 'start_within', minutes: 10 }, offeredAt: t0 })!;
    expect(questTimeLeftMs({ timer: { type: 'start_within', minutes: 10 }, offeredAt: t0, now: t0 + 999_999 })).toBe(0);
    expect(deadline).toBeGreaterThan(t0);
  });

  it('isQuestExpired only fires for open states past deadline', () => {
    const past = t0 - 1000;
    expect(isQuestExpired('offered', past, t0)).toBe(true);
    expect(isQuestExpired('accepted', past, t0)).toBe(true);
    expect(isQuestExpired('in_progress', past, t0)).toBe(true);
    expect(isQuestExpired('completed', past, t0)).toBe(false);
    expect(isQuestExpired('sealed', past, t0)).toBe(false);
    expect(isQuestExpired('offered', null, t0)).toBe(false);
  });
});
