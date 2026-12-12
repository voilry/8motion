import { INITIAL_PITY, pull, shardsForDuplicate, shopPickCost, canAffordPick, PULL_COST_KEYS } from './gates';
import { mulberry32 } from '../rng';
import { GATES } from '../constants';
import type { Rarity } from '../types';

const ORDER: Rarity[] = ['common', 'rare', 'epic', 'legendary'];

describe('pity guarantees over long simulations', () => {
  it('a legendary is guaranteed within every 90-pull window', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const rng = mulberry32(seed * 7919);
      let pity = { ...INITIAL_PITY };
      let sinceLegendary = 0;
      for (let i = 0; i < 300; i++) {
        const r = pull(rng, pity);
        pity = r.state;
        if (r.rarity === 'legendary') {
          expect(sinceLegendary).toBeLessThan(GATES.pityLegendaryAt);
          sinceLegendary = 0;
        } else {
          sinceLegendary++;
        }
      }
    }
  });

  it('rare or better is guaranteed within every 10-pull window', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const rng = mulberry32(seed * 104729);
      let pity = { ...INITIAL_PITY };
      let sinceRarePlus = 0;
      for (let i = 0; i < 300; i++) {
        const r = pull(rng, pity);
        pity = r.state;
        if (ORDER.indexOf(r.rarity) >= 1) {
          expect(sinceRarePlus).toBeLessThan(GATES.pityRareAt);
          sinceRarePlus = 0;
        } else {
          sinceRarePlus++;
        }
      }
    }
  });

  it('epic or better is guaranteed within every 40-pull window', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const rng = mulberry32(seed * 15485863);
      let pity = { ...INITIAL_PITY };
      let sinceEpicPlus = 0;
      for (let i = 0; i < 300; i++) {
        const r = pull(rng, pity);
        pity = r.state;
        if (ORDER.indexOf(r.rarity) >= 2) {
          expect(sinceEpicPlus).toBeLessThan(GATES.pityEpicAt);
          sinceEpicPlus = 0;
        } else {
          sinceEpicPlus++;
        }
      }
    }
  });

  it('pity counters reset on the rarity they track', () => {
    let pity = { ...INITIAL_PITY, pityRare: 9, pityEpic: 39, pityLegendary: 89 };
    const rng = mulberry32(12345);
    const r1 = pull(rng, pity);
    expect(r1.rarity).not.toBe('common'); // 9+1=10 → forced rare-or-better; roll decides which
    expect(r1.state.pityRare).toBe(0);
  });

  it('pity state persists across independent calls (carried by the caller)', () => {
    const rng = mulberry32(42);
    let pity = { ...INITIAL_PITY };
    const first = pull(rng, pity);
    pity = first.state;
    expect(pity.pullsTotal).toBe(1);
    const second = pull(rng, pity);
    expect(second.state.pullsTotal).toBe(2);
  });
});

describe('distribution sanity over 100k pulls', () => {
  it('roughly matches the advertised odds', () => {
    const rng = mulberry32(987654321);
    let pity = { ...INITIAL_PITY };
    const tally = { common: 0, rare: 0, epic: 0, legendary: 0 };
    for (let i = 0; i < 100_000; i++) {
      const r = pull(rng, pity);
      pity = r.state;
      tally[r.rarity]++;
    }
    expect(tally.common / 100_000).toBeGreaterThan(0.6);
    expect(tally.rare / 100_000).toBeGreaterThan(0.18);
    expect(tally.legendary / 100_000).toBeLessThan(0.06);
  });
});

describe('shards and shop', () => {
  it('duplicate conversion rates', () => {
    expect(shardsForDuplicate('common')).toBe(1);
    expect(shardsForDuplicate('rare')).toBe(3);
    expect(shardsForDuplicate('epic')).toBe(8);
    expect(shardsForDuplicate('legendary')).toBe(20);
  });

  it('shop pick costs and affordability', () => {
    expect(shopPickCost('rare')).toBe(15);
    expect(shopPickCost('epic')).toBe(40);
    expect(shopPickCost('legendary')).toBe(100);
    expect(canAffordPick(14, 'rare')).toBe(false);
    expect(canAffordPick(15, 'rare')).toBe(true);
  });

  it('a pull costs 3 keys', () => {
    expect(PULL_COST_KEYS).toBe(3);
  });
});
