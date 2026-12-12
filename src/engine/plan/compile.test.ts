import { compilePlan, CompileError } from './compile';
import { VALID_PLAN } from './fixtures';
import type { Plan } from '../types';

const planWith = (patch: (p: Plan) => void): Plan => {
  const p = JSON.parse(JSON.stringify(VALID_PLAN)) as Plan;
  patch(p);
  return p;
};

describe('compilePlan', () => {
  it('compiles the canonical plan', () => {
    const out = compilePlan(VALID_PLAN);
    expect(out.planId).toBe('plan-test-0001');
    expect(out.days).toEqual(['2026-03-16']);
    // 2 floors + 1 boss + 1 standalone
    expect(out.quests).toHaveLength(4);
    expect(out.dungeons).toHaveLength(1);
    expect(out.dungeons[0].floors).toBe(3);
    // boss is the payload of sealed event sealed-1 → starts sealed
    const boss = out.quests.find((q) => q.isBoss);
    expect(boss?.state).toBe('sealed');
    expect(out.quests.find((q) => q.key === 'quest-setup-1')?.state).toBe('offered');
  });

  it('is deterministic: two compiles produce identical output', () => {
    const a = compilePlan(VALID_PLAN);
    const b = compilePlan(VALID_PLAN);
    expect(a).toEqual(b);
    expect(a.fingerprint).toBe(b.fingerprint);
  });

  it('keeps ids stable across runs (idempotent upsert key)', () => {
    const a = compilePlan(VALID_PLAN);
    const b = compilePlan(VALID_PLAN);
    expect(a.quests.map((q) => q.id)).toEqual(b.quests.map((q) => q.id));
    expect(a.sealedEvents.map((s) => s.id)).toEqual(b.sealedEvents.map((s) => s.id));
  });

  it('marks hidden and boss-linked sealed payloads as sealed until revealed', () => {
    const p = planWith((plan) => {
      plan.sealed = [
        {
          id: 'sealed-hidden',
          type: 'hidden_quest',
          payloadRef: 'boss-1', // reuse known key; normally a hidden quest's own key
          condition: { leaf: 'floors_done_before', time: '15:00' },
          window: { start: '12:00', end: '20:00' },
          maxFires: 1,
        },
      ];
    });
    const out = compilePlan(p);
    const boss = out.quests.find((q) => q.key === 'boss-1');
    expect(boss?.state).toBe('sealed');
  });

  it('rolls a fire instant inside the window for random_window events', () => {
    const p = planWith((plan) => {
      plan.sealed = [
        {
          id: 'sealed-random',
          type: 'random_event',
          payloadRef: 'boss-1',
          condition: { leaf: 'random_window', from: '13:00', to: '18:00', seed: 'seed-1' },
          window: { start: '13:00', end: '18:00' },
          maxFires: 1,
        },
      ];
    });
    const a = compilePlan(p);
    const b = compilePlan(p);
    expect(a.sealedEvents[0].fireAt).not.toBeNull();
    expect(a.sealedEvents[0].fireAt).toBe(b.sealedEvents[0].fireAt);

    const fire = new Date(a.sealedEvents[0].fireAt!);
    const minutes = fire.getHours() * 60 + fire.getMinutes();
    expect(minutes).toBeGreaterThanOrEqual(13 * 60);
    expect(minutes).toBeLessThan(18 * 60);
  });

  it('leaves fireAt null for condition-driven sealed events', () => {
    const out = compilePlan(VALID_PLAN); // fixture uses floors_done_before
    expect(out.sealedEvents[0].fireAt).toBeNull();
  });

  it('exports native watch rules for scroll conditions only', () => {
    const p = planWith((plan) => {
      plan.sealed = [
        ...plan.sealed,
        {
          id: 'sealed-scroll',
          type: 'interrupt',
          payloadRef: 'boss-1',
          condition: {
            kind: 'all',
            children: [
              { leaf: 'scroll_minutes_gte', n: 40, windowMin: 180, categories: ['social', 'video'] },
              { leaf: 'idle_minutes_gte', n: 30 },
            ],
          },
          window: { start: '18:00', end: '23:00' },
          maxFires: 1,
        },
      ];
    });
    const out = compilePlan(p);
    expect(out.watchRules).toHaveLength(1);
    expect(out.watchRules[0]).toMatchObject({
      source: 'sealed',
      refId: 'sealed-scroll',
      kind: 'scroll_minutes_gte',
      params: { minutes: 40, windowMin: 180, categories: ['social', 'video'] },
    });
  });

  it('rejects a sealed event pointing at a missing quest', () => {
    const p = planWith((plan) => {
      plan.sealed[0].payloadRef = 'does-not-exist';
    });
    expect(() => compilePlan(p)).toThrow(CompileError);
  });

  it('rejects a rule pointing at a missing quest', () => {
    const p = planWith((plan) => {
      plan.rules = [{ id: 'rule-x', condition: { leaf: 'streak_gte', n: 3 }, action: { type: 'reveal', questKey: 'nope' } }];
    });
    expect(() => compilePlan(p)).toThrow(CompileError);
  });

  it('rejects structurally invalid input before compiling', () => {
    expect(() => compilePlan({ hello: 'world' })).toThrow(CompileError);
  });
});
