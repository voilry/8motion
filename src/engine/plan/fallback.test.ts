import { generateFallbackPlan } from './fallback';
import { validatePlan } from './validate';
import { VALID_PLAN } from './fixtures';

const opts = { forDates: ['2026-03-17'], now: 1_773_849_600_000, seed: 'seed-1' };

describe('generateFallbackPlan — previous plan available', () => {
  const fb = generateFallbackPlan(VALID_PLAN, opts);

  it('marks the plan as fallback with fresh ids and requested dates', () => {
    expect(fb.source).toBe('fallback');
    expect(fb.forDates).toEqual(['2026-03-17']);
    expect(fb.planId).not.toBe(VALID_PLAN.planId);
    expect(fb.generatedAt).toBe(opts.now);
  });

  it('strips sealed content and contingency rules', () => {
    expect(fb.sealed).toEqual([]);
    expect(fb.rules).toEqual([]);
    expect(fb.wakeTriggers).toEqual([]);
    expect(fb.questions).toEqual([]);
    expect(fb.nudges).toEqual([]);
  });

  it('scales effort down by 30% with the same themes', () => {
    const srcEffort =
      VALID_PLAN.dungeons[0].floors.reduce((a, q) => a + q.effortMin, 0) +
      VALID_PLAN.dungeons[0].bossFloor.effortMin +
      VALID_PLAN.quests.reduce((a, q) => a + q.effortMin, 0);
    const fbEffort =
      fb.dungeons[0].floors.reduce((a, q) => a + q.effortMin, 0) +
      fb.dungeons[0].bossFloor.effortMin +
      fb.quests.reduce((a, q) => a + q.effortMin, 0);
    expect(fbEffort).toBeLessThan(srcEffort);
    expect(fb.dungeons[0].theme).toBe(VALID_PLAN.dungeons[0].theme);
    expect(fb.dungeons[0].name).toBe(VALID_PLAN.dungeons[0].name);
  });

  it('gives fresh quest keys', () => {
    const origKeys = new Set([
      ...VALID_PLAN.quests.map((q) => q.key),
      ...VALID_PLAN.dungeons.flatMap((d) => [...d.floors, d.bossFloor].map((q) => q.key)),
    ]);
    const fbKeys = [
      ...fb.quests.map((q) => q.key),
      ...fb.dungeons.flatMap((d) => [...d.floors, d.bossFloor].map((q) => q.key)),
    ];
    for (const k of fbKeys) expect(origKeys.has(k)).toBe(false);
  });

  it('passes the validator', () => {
    const result = validatePlan(fb, { restedYesterday: true });
    expect(result.issues).toEqual([]);
  });

  it('is deterministic for the same seed', () => {
    const a = generateFallbackPlan(VALID_PLAN, opts);
    const b = generateFallbackPlan(VALID_PLAN, opts);
    expect(a).toEqual(b);
  });
});

describe('generateFallbackPlan — no history', () => {
  it('produces a minimal valid plan', () => {
    const fb = generateFallbackPlan(null, opts);
    expect(fb.source).toBe('fallback');
    expect(fb.quests.length).toBeGreaterThanOrEqual(2);
    expect(fb.quests.length).toBeLessThanOrEqual(4);
    const result = validatePlan(fb, { restedYesterday: true });
    expect(result.issues).toEqual([]);
  });

  it('works for two-day plans', () => {
    const fb = generateFallbackPlan(null, { ...opts, forDates: ['2026-03-17', '2026-03-18'] });
    expect(fb.forDates).toHaveLength(2);
    expect(validatePlan(fb, { restedYesterday: true }).ok).toBe(true);
  });
});
