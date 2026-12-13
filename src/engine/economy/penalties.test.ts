import { applyMissedDays, canLowerMode, lockExpiryFor } from './penalties';

const base = {
  mode: 'standard' as const,
  missedDays: 1,
  level: 10,
  xpIntoLevel: 500,
  totalBankedXp: 5000,
  gold: 400,
  shields: 0,
  overrideActive: false,
  weeklyAppliedRatio: 0,
  rankDroppedThisWeek: false,
};

describe('applyMissedDays — standard mode', () => {
  it('cuts nothing from banked totals but forfeits the streak', () => {
    const r = applyMissedDays({ ...base, missedDays: 4 });
    expect(r.xpLost).toBe(0);
    expect(r.goldLost).toBe(0);
    expect(r.xpIntoLevel).toBe(500);
    expect(r.totalBankedXp).toBe(5000);
    expect(r.streakForfeited).toBe(true);
  });
});

describe('applyMissedDays — hard mode', () => {
  it('cuts 10% per day up to 25% weekly cap', () => {
    const r = applyMissedDays({ ...base, mode: 'hard', missedDays: 1 });
    expect(r.xpLost).toBe(500); // 10% of 5000 banked
    expect(r.goldLost).toBe(40);
    expect(r.weeklyAppliedRatio).toBeCloseTo(0.1);

    const r3 = applyMissedDays({ ...base, mode: 'hard', missedDays: 3 });
    expect(r3.weeklyAppliedRatio).toBeCloseTo(0.25); // capped
    expect(r3.xpLost).toBe(1250); // 25% of 5000
  });

  it('respects the already-applied weekly budget', () => {
    const r = applyMissedDays({ ...base, mode: 'hard', missedDays: 3, weeklyAppliedRatio: 0.2 });
    expect(r.weeklyAppliedRatio).toBe(0.25);
    expect(r.xpLost).toBe(250); // only the remaining 5%
  });
});

describe('applyMissedDays — no mercy', () => {
  it('cuts 20% per day up to 40% weekly cap', () => {
    const r = applyMissedDays({ ...base, mode: 'no_mercy', missedDays: 2 });
    expect(r.weeklyAppliedRatio).toBeCloseTo(0.4);
    expect(r.xpLost).toBe(2000); // 40% of 5000
  });

  it('drops a rank when the cut exceeds the level xp, once per batch', () => {
    const r = applyMissedDays({
      ...base, mode: 'no_mercy', missedDays: 2,
      totalBankedXp: 500, xpIntoLevel: 150, level: 10,
    });
    // 40% of banked 500 = 200 > 150 in-level → level drops, once
    expect(r.level).toBe(9);
    expect(r.xpIntoLevel).toBe(0);
    expect(r.rankDropped).toBe(true);
  });

  it('does not drop more than one rank and never below level 1', () => {
    const r = applyMissedDays({
      ...base, mode: 'no_mercy', missedDays: 2,
      totalBankedXp: 500, xpIntoLevel: 10, level: 1,
    });
    expect(r.level).toBe(1);
    expect(r.rankDropped).toBe(false);
  });

  it('does not drop a rank if one already dropped this week', () => {
    const r = applyMissedDays({
      ...base, mode: 'no_mercy', missedDays: 2,
      totalBankedXp: 500, xpIntoLevel: 150, rankDroppedThisWeek: true,
    });
    expect(r.level).toBe(10);
    expect(r.rankDropped).toBe(false);
    expect(r.xpIntoLevel).toBe(0); // still wiped
  });

  it('no rank slip when the cut fits inside the level', () => {
    const r = applyMissedDays({
      ...base, mode: 'no_mercy', missedDays: 1,
      totalBankedXp: 1000, xpIntoLevel: 500,
    });
    expect(r.xpLost).toBe(200);
    expect(r.level).toBe(10);
    expect(r.xpIntoLevel).toBe(300);
    expect(r.rankDropped).toBe(false);
  });
});

describe('applyMissedDays — shields and overrides', () => {
  it('shields absorb whole days before any cut', () => {
    const r = applyMissedDays({ ...base, mode: 'hard', missedDays: 2, shields: 5 });
    expect(r.shieldsUsed).toBe(2);
    expect(r.shieldsLeft).toBe(3);
    expect(r.xpLost).toBe(0);
    expect(r.penalisedDays).toBe(0);
  });

  it('shields only cover what they can', () => {
    const r = applyMissedDays({ ...base, mode: 'hard', missedDays: 3, shields: 1 });
    expect(r.shieldsUsed).toBe(1);
    expect(r.penalisedDays).toBe(2);
    expect(r.xpLost).toBe(1000); // 2 days: 20% of 5000
  });

  it('a fully shielded gap keeps the streak; a partial gap breaks it', () => {
    const full = applyMissedDays({ ...base, missedDays: 2, shields: 2 });
    expect(full.streakForfeited).toBe(false);
    const partial = applyMissedDays({ ...base, missedDays: 3, shields: 2 });
    expect(partial.streakForfeited).toBe(true);
  });

  it('an active override suspends everything and consumes no shield', () => {
    const r = applyMissedDays({ ...base, mode: 'no_mercy', missedDays: 5, shields: 2, overrideActive: true });
    expect(r).toMatchObject({
      xpLost: 0,
      goldLost: 0,
      shieldsUsed: 0,
      shieldsLeft: 2,
      streakForfeited: false,
      skipped: 'override',
    });
  });
});

describe('mode lock-in', () => {
  const t0 = Date.parse('2026-03-15T00:00:00Z');

  it('allows raising at any time', () => {
    expect(canLowerMode('standard', 'hard', undefined, t0).allowed).toBe(true);
    expect(canLowerMode('hard', 'no_mercy', t0 + 9999999, t0).allowed).toBe(true);
  });

  it('blocks lowering hard/no_mercy while locked', () => {
    const until = lockExpiryFor(t0);
    expect(canLowerMode('hard', 'standard', until, t0 + 1000).allowed).toBe(false);
    expect(canLowerMode('no_mercy', 'hard', until, t0 + 1000).allowed).toBe(false);
    expect(canLowerMode('hard', 'standard', until, until + 1).allowed).toBe(true);
  });

  it('standard has nothing to lower', () => {
    expect(canLowerMode('standard', 'standard', undefined, t0).allowed).toBe(true);
  });
});
