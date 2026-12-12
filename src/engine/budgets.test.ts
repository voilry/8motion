import {
  canSpend,
  freshBudget,
  recordInterruptOutcome,
  remaining,
  rolloverIfNewDay,
  spend,
} from './budgets';

const quiet = { start: '22:00' as const, end: '07:00' as const };
const at = (h: number, m = 0) => new Date(2026, 2, 15, h, m, 0);

describe('daily caps', () => {
  it('enforces the interrupt cap of 2', () => {
    let l = freshBudget('2026-03-15');
    expect(remaining(l, 'interrupt')).toBe(2);
    l = spend(l, 'interrupt');
    l = spend(l, 'interrupt');
    expect(canSpend(l, 'interrupt', { now: at(12), quiet }).allowed).toBe(false);
    expect((canSpend(l, 'interrupt', { now: at(12), quiet }) as { reason: string }).reason).toBe('cap_reached');
  });

  it('tracks each kind independently', () => {
    let l = freshBudget('2026-03-15');
    l = spend(l, 'interrupt');
    l = spend(l, 'interrupt');
    expect(canSpend(l, 'nudge', { now: at(12) }).allowed).toBe(true);
    expect(canSpend(l, 'question_card', { now: at(12) }).allowed).toBe(true);
  });

  it('allows question cards during quiet hours but not interrupts/nudges/wakes', () => {
    const l = freshBudget('2026-03-15');
    expect(canSpend(l, 'question_card', { now: at(23, 30), quiet }).allowed).toBe(true);
    expect((canSpend(l, 'interrupt', { now: at(23, 30), quiet }) as { reason: string }).reason).toBe('quiet_hours');
    expect((canSpend(l, 'nudge', { now: at(23, 30), quiet }) as { reason: string }).reason).toBe('quiet_hours');
    expect((canSpend(l, 'midday_wake', { now: at(6, 0), quiet }) as { reason: string }).reason).toBe('quiet_hours');
  });
});

describe('interrupt cooldown', () => {
  it('blocks interrupts for 90 minutes after a decline', () => {
    let l = freshBudget('2026-03-15');
    l = recordInterruptOutcome(l, 'decline', at(12, 0));
    expect((canSpend(l, 'interrupt', { now: at(13, 29), quiet }) as { reason: string }).reason).toBe('cooldown');
    expect(canSpend(l, 'interrupt', { now: at(13, 31), quiet }).allowed).toBe(true);
  });

  it('blocks for 45 minutes after an accept', () => {
    let l = freshBudget('2026-03-15');
    l = recordInterruptOutcome(l, 'accept', at(12, 0));
    expect((canSpend(l, 'interrupt', { now: at(12, 44), quiet }) as { reason: string }).reason).toBe('cooldown');
    expect(canSpend(l, 'interrupt', { now: at(12, 46), quiet }).allowed).toBe(true);
  });

  it('cooldown does not affect other kinds', () => {
    const l = recordInterruptOutcome(freshBudget('2026-03-15'), 'decline', at(12, 0));
    expect(canSpend(l, 'nudge', { now: at(12, 5), quiet }).allowed).toBe(true);
  });
});

describe('day rollover', () => {
  it('resets counters and cooldowns on a new day', () => {
    let l = freshBudget('2026-03-15');
    l = spend(l, 'interrupt');
    l = spend(l, 'interrupt');
    l = recordInterruptOutcome(l, 'decline', at(12, 0));
    const next = rolloverIfNewDay(l, '2026-03-16');
    expect(next.used.interrupt).toBe(0);
    expect(next.interruptCooldownUntil).toBeNull();
    expect(next.day).toBe('2026-03-16');
  });

  it('keeps state within the same day', () => {
    const l = spend(freshBudget('2026-03-15'), 'interrupt');
    expect(rolloverIfNewDay(l, '2026-03-15')).toBe(l);
  });
});
