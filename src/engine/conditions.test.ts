import { evaluateCondition, timeInWindow, type ConditionContext } from './conditions';
import type { Condition } from './types';

const base: ConditionContext = {
  now: new Date(2026, 2, 15, 14, 30, 0), // 14:30 local
  dayType: 'normal',
  mode: 'standard',
  questStates: { 'quest-1': 'completed', 'quest-2': 'in_progress' },
  floorClearsToday: [new Date(2026, 2, 15, 9, 0, 0).getTime()],
  streak: 6,
  idleMinutes: 47,
  userState: 'scrolling',
  scrollMinutes: 52,
  tags: ['low_energy', 'knee'],
  completedToday: 3,
};

const ev = (c: Condition, ctx: Partial<ConditionContext> = {}) =>
  evaluateCondition(c, { ...base, ...ctx });

describe('timeInWindow', () => {
  it('handles non-wrapping windows', () => {
    expect(timeInWindow('13:00', '12:00', '18:00')).toBe(true);
    expect(timeInWindow('18:00', '12:00', '18:00')).toBe(false);
    expect(timeInWindow('11:59', '12:00', '18:00')).toBe(false);
  });
  it('handles midnight-wrapping windows', () => {
    expect(timeInWindow('23:30', '22:00', '07:00')).toBe(true);
    expect(timeInWindow('02:00', '22:00', '07:00')).toBe(true);
    expect(timeInWindow('12:00', '22:00', '07:00')).toBe(false);
    expect(timeInWindow('07:00', '22:00', '07:00')).toBe(false);
  });
  it('empty window (from == to) is never open', () => {
    expect(timeInWindow('12:00', '12:00', '12:00')).toBe(false);
  });
});

describe('leaves', () => {
  it('time_between', () => {
    expect(ev({ leaf: 'time_between', from: '13:00', to: '15:00' })).toBe(true);
    expect(ev({ leaf: 'time_between', from: '15:00', to: '16:00' })).toBe(false);
  });

  it('random_window is a plain window check', () => {
    expect(ev({ leaf: 'random_window', from: '13:00', to: '15:00', seed: 'abc' })).toBe(true);
    expect(ev({ leaf: 'random_window', from: '18:00', to: '19:00', seed: 'abc' })).toBe(false);
  });

  it('quest_state', () => {
    expect(ev({ leaf: 'quest_state', questId: 'quest-1', state: 'completed' })).toBe(true);
    expect(ev({ leaf: 'quest_state', questId: 'quest-1', state: 'offered' })).toBe(false);
    expect(ev({ leaf: 'quest_state', questId: 'unknown', state: 'completed' })).toBe(false);
  });

  it('floors_done_before', () => {
    expect(ev({ leaf: 'floors_done_before', time: '10:00' })).toBe(true);
    expect(ev({ leaf: 'floors_done_before', time: '08:00' })).toBe(false);
  });

  it('streak_gte', () => {
    expect(ev({ leaf: 'streak_gte', n: 6 })).toBe(true);
    expect(ev({ leaf: 'streak_gte', n: 7 })).toBe(false);
  });

  it('day_type_is', () => {
    expect(ev({ leaf: 'day_type_is', dayType: 'normal' })).toBe(true);
    expect(ev({ leaf: 'day_type_is', dayType: 'rest' })).toBe(false);
  });

  it('idle_minutes_gte', () => {
    expect(ev({ leaf: 'idle_minutes_gte', n: 45 })).toBe(true);
    expect(ev({ leaf: 'idle_minutes_gte', n: 48 })).toBe(false);
  });

  it('user_state_in', () => {
    expect(ev({ leaf: 'user_state_in', states: ['scrolling', 'idle'] })).toBe(true);
    expect(ev({ leaf: 'user_state_in', states: ['active'] })).toBe(false);
    expect(ev({ leaf: 'user_state_in', states: ['active'] }, { userState: null })).toBe(false);
  });

  it('scroll_minutes_gte', () => {
    expect(ev({ leaf: 'scroll_minutes_gte', n: 45, windowMin: 180, categories: ['social'] })).toBe(true);
    expect(ev({ leaf: 'scroll_minutes_gte', n: 60, windowMin: 180, categories: ['social'] })).toBe(false);
  });

  it('completed_count_gte', () => {
    expect(ev({ leaf: 'completed_count_gte', n: 3 })).toBe(true);
    expect(ev({ leaf: 'completed_count_gte', n: 4 })).toBe(false);
  });

  it('tag_present', () => {
    expect(ev({ leaf: 'tag_present', tag: 'knee' })).toBe(true);
    expect(ev({ leaf: 'tag_present', tag: 'travel' })).toBe(false);
  });

  it('mode_is', () => {
    expect(ev({ leaf: 'mode_is', mode: 'standard' })).toBe(true);
    expect(ev({ leaf: 'mode_is', mode: 'no_mercy' })).toBe(false);
  });
});

describe('combinators', () => {
  const inner: Condition = { leaf: 'streak_gte', n: 5 };
  const other: Condition = { leaf: 'completed_count_gte', n: 3 };

  it('all requires every child', () => {
    expect(ev({ kind: 'all', children: [inner, other] })).toBe(true);
    expect(ev({ kind: 'all', children: [inner, { leaf: 'streak_gte', n: 99 }] })).toBe(false);
  });

  it('any requires at least one child', () => {
    expect(ev({ kind: 'any', children: [{ leaf: 'streak_gte', n: 99 }, other] })).toBe(true);
    expect(ev({ kind: 'any', children: [{ leaf: 'streak_gte', n: 99 }] })).toBe(false);
  });

  it('not negates', () => {
    expect(ev({ kind: 'not', child: inner })).toBe(false);
    expect(ev({ kind: 'not', child: { kind: 'not', child: inner } })).toBe(true);
  });

  it('nests deeply', () => {
    const tree: Condition = {
      kind: 'all',
      children: [
        { leaf: 'time_between', from: '12:00', to: '18:00' },
        {
          kind: 'any',
          children: [
            { leaf: 'completed_count_gte', n: 3 },
            { kind: 'not', child: { leaf: 'tag_present', tag: 'sick' } },
          ],
        },
      ],
    };
    expect(ev(tree)).toBe(true);
    expect(ev(tree, { tags: ['sick'], completedToday: 0 })).toBe(false);
  });
});
