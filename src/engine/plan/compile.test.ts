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
              {
                leaf: 'scroll_minutes_gte',
                n: 40,
                windowMin: 180,
                categories: ['social', 'video'],
              },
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
      nativeEligible: false,
    });
  });

  it('keeps direct native watch ids stable across compile seeds and preserves the window', () => {
    const p = planWith((plan) => {
      plan.sealed = [
        {
          id: 'sealed-scroll',
          type: 'interrupt',
          payloadRef: 'boss-1',
          condition: { leaf: 'scroll_minutes_gte', n: 20, windowMin: 30, categories: ['social'] },
          window: { start: '18:00', end: '23:00' },
          maxFires: 1,
        },
      ];
    });
    const a = compilePlan(p, { seed: 'run-a' });
    const b = compilePlan(p, { seed: 'run-b' });
    expect(a.watchRules[0]).toMatchObject({
      nativeEligible: true,
      window: { start: '18:00', end: '23:00' },
    });
    expect(a.watchRules[0]!.id).toBe(b.watchRules[0]!.id);
  });

  it('compiles independent day-scoped rows for a two-day plan', () => {
    const p = planWith((plan) => {
      const secondDay = '2026-03-17';
      plan.forDates = ['2026-03-16', secondDay];
      plan.dungeons[0]!.day = '2026-03-16';
      plan.dungeons.push({ ...JSON.parse(JSON.stringify(plan.dungeons[0]!)), day: secondDay });
      plan.quests[0]!.day = '2026-03-16';
      plan.quests.push({ ...JSON.parse(JSON.stringify(plan.quests[0]!)), day: secondDay });
      plan.sealed[0]!.day = '2026-03-16';
      plan.sealed.push({ ...plan.sealed[0]!, day: secondDay });
      plan.questions[0]!.day = '2026-03-16';
      plan.questions.push({ ...plan.questions[0]!, day: secondDay });
    });

    const out = compilePlan(p);
    expect(out.quests).toHaveLength(8);
    expect(out.quests.filter((q) => q.day === '2026-03-16')).toHaveLength(4);
    expect(out.quests.filter((q) => q.day === '2026-03-17')).toHaveLength(4);
    expect(out.dungeons.map((d) => d.day)).toEqual(['2026-03-16', '2026-03-17']);
    expect(out.sealedEvents.map((ev) => ev.day)).toEqual(['2026-03-16', '2026-03-17']);
    expect(out.questions.map((q) => q.day)).toEqual(['2026-03-16', '2026-03-17']);
    expect(new Set(out.quests.map((q) => q.id)).size).toBe(8);
    expect(new Set(out.sealedEvents.map((ev) => ev.id)).size).toBe(2);
    expect(new Set(out.questions.map((q) => q.id)).size).toBe(2);
  });

  it('rejects content assigned outside the plan dates', () => {
    const p = planWith((plan) => {
      plan.quests[0]!.day = '2026-03-17';
    });
    expect(() => compilePlan(p)).toThrow(CompileError);
  });

  it('rejects a sealed event pointing at a missing quest', () => {
    const p = planWith((plan) => {
      plan.sealed[0].payloadRef = 'does-not-exist';
    });
    expect(() => compilePlan(p)).toThrow(CompileError);
  });

  it('rejects a rule pointing at a missing quest', () => {
    const p = planWith((plan) => {
      plan.rules = [
        {
          id: 'rule-x',
          condition: { leaf: 'streak_gte', n: 3 },
          action: { type: 'reveal', questKey: 'nope' },
        },
      ];
    });
    expect(() => compilePlan(p)).toThrow(CompileError);
  });

  it('rejects structurally invalid input before compiling', () => {
    expect(() => compilePlan({ hello: 'world' })).toThrow(CompileError);
  });
});
