import { colors, palette } from '../colors';
import { motionTiming, spring, springs } from '../motion';
import { radii } from '../radii';
import { spacing } from '../spacing';
import { typeScale } from '../typography';

describe('theme tokens', () => {
  it('matches the design.md 4.1 core palette exactly', () => {
    expect(palette.space).toBe('#100D0C');
    expect(palette.spaceLift).toBe('#17130F');
    expect(palette.surface1).toBe('#1B1715');
    expect(palette.surface2).toBe('#262120');
    expect(palette.surface3).toBe('#322C29');
    expect(palette.bone).toBe('#F1EBDD');
    expect(palette.boneDim).toBe('#DDD5C4');
    expect(palette.ink).toBe('#14110F');
    expect(palette.text1).toBe('#F1EBDD');
    expect(palette.text2).toBe('#B0A79A');
    expect(palette.text3).toBe('#867E73');
  });

  it('matches the design.md 4.2 accent palette exactly', () => {
    expect(palette.ember).toBe('#F5A524');
    expect(palette.emberContainer).toBe('#3A2B10');
    expect(palette.onEmberContainer).toBe('#FFD08A');
    expect(palette.clay).toBe('#E8684A');
    expect(palette.clayContainer).toBe('#3A1C16');
    expect(palette.onClayContainer).toBe('#FFB4A3');
    expect(palette.sage).toBe('#9CCB8F');
    expect(palette.sageContainer).toBe('#1E2B1B');
    expect(palette.onSageContainer).toBe('#C9EDBE');
  });

  it('matches the design.md 4.3 rarity palette exactly', () => {
    expect(colors.rarity).toEqual({
      common: '#DDD5C4',
      rare: '#8DB7E0',
      epic: '#B79CE6',
      legendary: '#F5A524',
    });
  });

  it('radii match design.md 6.2', () => {
    expect(radii).toEqual({ sm: 16, md: 24, lg: 32, xl: 44, full: 999 });
  });

  it('spacing scale matches design.md 7', () => {
    expect(Object.values(spacing)).toEqual([4, 8, 12, 16, 24, 32, 48, 64, 96]);
  });

  it('typography scale matches design.md 5.2', () => {
    expect(typeScale.displayXl).toMatchObject({ fontSize: 64, lineHeight: 64 });
    expect(typeScale.displayL).toMatchObject({ fontSize: 44, lineHeight: 48 });
    expect(typeScale.displayM).toMatchObject({ fontSize: 32, lineHeight: 38 });
    expect(typeScale.title).toMatchObject({ fontSize: 24, lineHeight: 30 });
    expect(typeScale.bodyL).toMatchObject({ fontSize: 18, lineHeight: 27 });
    expect(typeScale.body).toMatchObject({ fontSize: 16, lineHeight: 24 });
    expect(typeScale.label).toMatchObject({ fontSize: 14, lineHeight: 20 });
    expect(typeScale.caption).toMatchObject({ fontSize: 12, lineHeight: 16 });
  });
});

describe('spring helper (design.md 8.2)', () => {
  it('computes damping = 2 * ratio * sqrt(stiffness) (mass 1)', () => {
    expect(spring(800, 0.6).damping).toBeCloseTo(2 * 0.6 * Math.sqrt(800), 10);
  });

  it('ships the seven Expressive tokens with the documented damping values', () => {
    expect(springs.spatialFast.damping).toBeCloseTo(34, 0);
    expect(springs.spatialDefault.damping).toBeCloseTo(31, 0);
    expect(springs.spatialSlow.damping).toBeCloseTo(22.6, 1);
    expect(springs.spatialCalm.damping).toBeCloseTo(47.6, 1);
    expect(springs.effectsFast.damping).toBeCloseTo(123, 0);
    expect(springs.effectsDefault.damping).toBeCloseTo(80, 0);
    expect(springs.effectsSlow.damping).toBeCloseTo(56.6, 1);
  });

  it('effects springs never overshoot (ratio 1), spatial springs do (ratio < 1)', () => {
    for (const s of [springs.effectsFast, springs.effectsDefault, springs.effectsSlow]) {
      expect(s.dampingRatio).toBe(1);
    }
    for (const s of [springs.spatialFast, springs.spatialDefault]) {
      expect(s.dampingRatio).toBeLessThan(1);
    }
  });

  it('momentum timing stays within the design budgets', () => {
    expect(motionTiming.momentInteractiveMs).toBeLessThanOrEqual(2500);
    expect(motionTiming.maxStaggerTotalMs).toBeLessThanOrEqual(600);
    expect(motionTiming.exitRatio).toBeLessThan(1);
  });
});
