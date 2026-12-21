import { generateMockPlan } from './mockPlanner';
import { mockProvider } from './mockProvider';
import { validatePlan } from '../../engine/plan/validate';
import { compilePlan } from '../../engine/plan/compile';
import { MODES } from '../../engine/constants';
import type { Mode, Persona } from '../../engine/types';
import { freshTestDb } from '../../data/testUtils';
import { createInMemoryFs } from '../memory/fs';
import { seedCoreMemory } from '../memory/seed';
import { runNightlyPlan } from '../nightly';
import { runAwakening, type AwakeningInput } from '../awakening';

const MODES_LIST: Mode[] = ['standard', 'hard', 'no_mercy'];
const PERSONAS: Persona[] = ['default', 'sarcastic', 'cute'];

describe('mock planner property test', () => {
  it('1000 seeds × modes × personas all pass the validator', () => {
    for (let i = 0; i < 1000; i++) {
      const mode = MODES_LIST[i % 3]!;
      const persona = PERSONAS[Math.floor(i / 3) % 3]!;
      const plan = generateMockPlan({ forDates: ['2027-02-01'], mode, persona, seed: `prop-${i}` });
      const result = validatePlan(plan);
      if (!result.ok) {
        throw new Error(
          `seed prop-${i} (${mode}/${persona}) failed: ${result.issues.map((x) => `${x.code}@${x.path}: ${x.message}`).join('; ')}`,
        );
      }
      expect(() => compilePlan(plan, { now: 1_800_000_000_000, seed: `prop-${i}` })).not.toThrow();
    }
  }, 240_000);

  it('respects the mode effort caps', () => {
    for (const mode of MODES_LIST) {
      const plan = generateMockPlan({
        forDates: ['2027-02-01'],
        mode,
        persona: 'default',
        seed: 'effort-check',
      });
      const total =
        plan.quests.reduce((a, q) => a + q.effortMin, 0) +
        plan.dungeons.reduce(
          (a, d) => a + d.floors.reduce((x, f) => x + f.effortMin, 0) + d.bossFloor.effortMin,
          0,
        );
      expect(total).toBeLessThanOrEqual(MODES.effortCap[mode]);
    }
  });

  it('authored nudges are optional and left empty by the deterministic planner', () => {
    const plan = generateMockPlan({
      forDates: ['2027-02-01'],
      mode: 'standard',
      persona: 'default',
      seed: 'nudge-check',
    });
    expect(plan.nudges).toEqual([]);
  });

  it('creates day-scoped content for a two-day plan', () => {
    for (const mode of MODES_LIST) {
      const plan = generateMockPlan({
        forDates: ['2027-02-01', '2027-02-02'],
        mode,
        persona: 'default',
        seed: `two-days-${mode}`,
      });
      expect(validatePlan(plan).ok).toBe(true);
      expect([...new Set(plan.quests.map((q) => q.day))].sort()).toEqual([
        '2027-02-01',
        '2027-02-02',
      ]);
      expect([...new Set(plan.dungeons.map((d) => d.day))].sort()).toEqual([
        '2027-02-01',
        '2027-02-02',
      ]);
      expect(plan.questions.map((q) => q.day)).toEqual(['2027-02-01', '2027-02-02']);
    }
  });

  it('is deterministic for the same seed and clock', () => {
    const now = 1_800_000_000_000;
    const a = generateMockPlan({
      forDates: ['2027-02-01'],
      mode: 'hard',
      persona: 'cute',
      seed: 'det',
      now,
    });
    const b = generateMockPlan({
      forDates: ['2027-02-01'],
      mode: 'hard',
      persona: 'cute',
      seed: 'det',
      now,
    });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
});

const awakeningInput: AwakeningInput = {
  answers: { 'What have you tried?': 'everything', 'Why now?': 'a birthday' },
  letter: 'Dear future me, I am writing this because I miss who I was.',
  mode: 'standard',
  persona: 'default',
  goals: ['Run a sub-25 5k'],
};

describe('mock provider end-to-end', () => {
  it('runs the whole nightly flow on mock', async () => {
    const db = freshTestDb();
    const fs = createInMemoryFs();
    await seedCoreMemory(fs);
    const out = await runNightlyPlan({
      db,
      provider: mockProvider,
      fs,
      now: new Date(2026, 11, 13, 10),
      seed: 'nightly-mock-test',
      digestText: 'days_missed: 0',
    });
    expect(out.status).toBe('submitted');
    const row = db.first<{ source: string }>('SELECT source FROM plans');
    expect(row?.source).toBe('mock');
  });

  it('runs the awakening flow on mock', async () => {
    const db = freshTestDb();
    const fs = createInMemoryFs();
    await seedCoreMemory(fs);
    const out = await runAwakening({
      db,
      provider: mockProvider,
      fs,
      input: awakeningInput,
      now: new Date(2026, 11, 13, 10),
      seed: 'awakening-mock-test',
    });
    expect(out.status).toBe('completed');
    expect(out.statsCreated).toHaveLength(3);
    expect(out.setCreated).toBeTruthy();
    const plan = db.first<{ source: string }>('SELECT source FROM plans');
    expect(plan?.source).toBe('mock');
  });
});
