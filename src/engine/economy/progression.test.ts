import {
  applyXp,
  nextStreak,
  questReward,
  questStake,
  rankForLevel,
  streakBonusDays,
  xpToNext,
} from './progression';

describe('xpToNext', () => {
  it('matches the documented curve at sample points', () => {
    expect(xpToNext(1)).toBe(Math.round(60 + 45 * 1)); // 105
    expect(xpToNext(2)).toBe(Math.round(60 + 45 * Math.pow(2, 1.25)));
    expect(xpToNext(20)).toBeGreaterThan(xpToNext(10));
    expect(xpToNext(10)).toBeGreaterThan(xpToNext(5));
  });

  it('is monotonically increasing across levels 1..100', () => {
    for (let l = 1; l < 100; l++) {
      expect(xpToNext(l + 1)).toBeGreaterThanOrEqual(xpToNext(l));
    }
  });
});

describe('rankForLevel', () => {
  it.each([
    [1, 'E'], [9, 'E'], [10, 'D'], [19, 'D'], [20, 'C'], [34, 'C'],
    [35, 'B'], [54, 'B'], [55, 'A'], [79, 'A'], [80, 'S'], [250, 'S'],
  ] as const)('level %i → %s', (level, rank) => {
    expect(rankForLevel(level)).toBe(rank);
  });
});

describe('applyXp', () => {
  it('fills the current level first', () => {
    const r = applyXp({ level: 1, xpIntoLevel: 0 }, 50);
    expect(r).toEqual({ level: 1, xpIntoLevel: 50, levelsGained: 0 });
  });

  it('levels up and carries overflow', () => {
    const need = xpToNext(1);
    const r = applyXp({ level: 1, xpIntoLevel: need - 10 }, 30);
    expect(r.level).toBe(2);
    expect(r.xpIntoLevel).toBe(20);
    expect(r.levelsGained).toBe(1);
  });

  it('gains multiple levels from a large award', () => {
    const r = applyXp({ level: 1, xpIntoLevel: 0 }, 10_000);
    expect(r.level).toBeGreaterThan(2);
    expect(r.xpIntoLevel).toBeGreaterThanOrEqual(0);
    expect(r.xpIntoLevel).toBeLessThan(xpToNext(r.level));
  });

  it('never goes negative', () => {
    const r = applyXp({ level: 3, xpIntoLevel: 10 }, 0);
    expect(r).toEqual({ level: 3, xpIntoLevel: 10, levelsGained: 0 });
  });
});

describe('questReward', () => {
  it('pays base xp by difficulty with multiplier', () => {
    expect(questReward({ difficulty: 1, rewardMultiplier: 1, streakDays: 0 }).xp).toBe(10);
    expect(questReward({ difficulty: 3, rewardMultiplier: 1, streakDays: 0 }).xp).toBe(35);
    expect(questReward({ difficulty: 5, rewardMultiplier: 1, streakDays: 0 }).xp).toBe(80);
  });

  it('applies the multiplier with rounding', () => {
    expect(questReward({ difficulty: 3, rewardMultiplier: 1.2, streakDays: 0 }).xp).toBe(42);
    expect(questReward({ difficulty: 1, rewardMultiplier: 0.8, streakDays: 0 }).xp).toBe(8);
  });

  it('applies streak bonus at 2%/day capped at 30%', () => {
    const r5 = questReward({ difficulty: 5, rewardMultiplier: 1, streakDays: 5 });
    expect(r5.xp).toBe(Math.round(80 * 1.1));
    const r100 = questReward({ difficulty: 5, rewardMultiplier: 1, streakDays: 100 });
    expect(r100.xp).toBe(Math.round(80 * 1.3));
  });

  it('partial completion pays half, gold follows xp', () => {
    const full = questReward({ difficulty: 2, rewardMultiplier: 1, streakDays: 0 });
    const part = questReward({ difficulty: 2, rewardMultiplier: 1, streakDays: 0, partial: true });
    expect(part.xp).toBe(Math.round(full.xp / 2));
    expect(part.gold).toBe(Math.floor(part.xp / 2));
  });

  it('gold is half of xp rounded down', () => {
    const r = questReward({ difficulty: 2, rewardMultiplier: 1, streakDays: 0 });
    expect(r.gold).toBe(Math.floor(20 / 2));
  });

  it('clamps out-of-range difficulty into the table', () => {
    expect(questReward({ difficulty: 0 as 1, rewardMultiplier: 1, streakDays: 0 }).xp).toBe(10);
    expect(questReward({ difficulty: 9 as 5, rewardMultiplier: 1, streakDays: 0 }).xp).toBe(80);
  });
});

describe('questStake', () => {
  it('uses 25% of the base quest reward per level, without streak bonuses', () => {
    expect(
      questStake({ difficulty: 3, rewardMultiplier: 1, stakes: { kind: 'xp', level: 1 } }),
    ).toEqual({ kind: 'xp', amount: 9 });
    expect(
      questStake({ difficulty: 3, rewardMultiplier: 1, stakes: { kind: 'gold', level: 2 } }),
    ).toEqual({ kind: 'gold', amount: 9 });
  });

  it('uses levels as streak days and has a zero no-op stake', () => {
    expect(
      questStake({ difficulty: 3, rewardMultiplier: 1, stakes: { kind: 'streak', level: 3 } }),
    ).toEqual({ kind: 'streak', amount: 3 });
    expect(
      questStake({ difficulty: 3, rewardMultiplier: 1, stakes: { kind: 'none', level: 0 } }),
    ).toEqual({ kind: 'none', amount: 0 });
  });
});

describe('streaks', () => {
  it('increments on closed days (even zero-quest days)', () => {
    expect(nextStreak(4, 'closed')).toBe(5);
  });
  it('resets on missed days', () => {
    expect(nextStreak(4, 'missed')).toBe(0);
  });
  it('caps the bonus window', () => {
    expect(streakBonusDays(100)).toBe(15);
    expect(streakBonusDays(3)).toBe(3);
  });
});
