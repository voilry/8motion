import { keysForCompletion, rollCompletion } from './roll';
import { mulberry32 } from '../rng';

const counts = { normal: 0, bonus: 0, critical: 0 };
const N = 100_000;
for (let seed = 1; seed <= N; seed++) {
  const r = rollCompletion(mulberry32(seed), 100, 50);
  counts[r.kind]++;
  if (r.kind === 'normal' && (r.bonusGold !== 0 || r.bonusXp !== 0)) {
    throw new Error('normal roll modified the base reward');
  }
}

describe('roll distribution over 100k seeded rolls', () => {
  it('normal ≈ 80%, bonus ≈ 17%, critical ≈ 3%', () => {
    expect(counts.normal / N).toBeGreaterThan(0.77);
    expect(counts.normal / N).toBeLessThan(0.83);
    expect(counts.bonus / N).toBeGreaterThan(0.15);
    expect(counts.bonus / N).toBeLessThan(0.19);
    expect(counts.critical / N).toBeGreaterThan(0.02);
    expect(counts.critical / N).toBeLessThan(0.04);
  });
});

describe('rollCompletion payouts', () => {
  it('bonus pays 50% extra gold based on base gold', () => {
    for (let seed = 1; seed < 10_000; seed++) {
      const r = rollCompletion(mulberry32(seed), 100, 40);
      if (r.kind === 'bonus') {
        expect(r.bonusGold).toBe(20);
        expect(r.bonusXp).toBe(0);
        return;
      }
    }
    throw new Error('no bonus found in 10k seeds');
  });

  it('critical pays +100% gold, +25% xp, one key', () => {
    for (let seed = 1; seed < 10_000; seed++) {
      const r = rollCompletion(mulberry32(seed), 100, 40);
      if (r.kind === 'critical') {
        expect(r.bonusGold).toBe(40);
        expect(r.bonusXp).toBe(25);
        expect(r.keys).toBe(1);
        return;
      }
    }
    throw new Error('no critical found in 10k seeds');
  });
});

describe('keysForCompletion', () => {
  it('awards a key every 3 quests and carries the counter', () => {
    const a = keysForCompletion({ questsSinceKey: 0 }, { isBossFloor: false, wasCritical: false });
    expect(a.keys).toBe(0);
    const b = keysForCompletion(a.counters, { isBossFloor: false, wasCritical: false });
    expect(b.keys).toBe(0);
    const c = keysForCompletion(b.counters, { isBossFloor: false, wasCritical: false });
    expect(c.keys).toBe(1);
    expect(c.counters.questsSinceKey).toBe(0);
  });

  it('awards a key for a boss floor independently', () => {
    const r = keysForCompletion({ questsSinceKey: 0 }, { isBossFloor: true, wasCritical: false });
    expect(r.keys).toBe(1);
  });

  it('awards a key for a critical on top of counter progress', () => {
    const r = keysForCompletion({ questsSinceKey: 2 }, { isBossFloor: false, wasCritical: true });
    // counter fills (3rd quest) + critical = 2 keys
    expect(r.keys).toBe(2);
  });
});
