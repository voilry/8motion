import {
  canChangeClass,
  isSetComplete,
  statDeltasForOutcome,
  validateCodexSetProposal,
  verifyTitleEvidence,
  weeksSinceLastStat,
  type CodexSetProposal,
} from './logic';

const week = 7 * 24 * 3600 * 1000;

describe('stat evidence', () => {
  const stats = [
    { id: 's1', rule: { categories: ['movement'] } },
    { id: 's2', rule: { needTags: ['health'] } },
    { id: 's3', rule: { categories: ['deep_work'], needTags: ['competence'] } },
  ];

  it('awards +1 per matching stat', () => {
    const deltas = statDeltasForOutcome(stats, { category: 'movement', needTag: 'health' });
    expect(deltas).toEqual([
      { statId: 's1', delta: 1, source: 'movement' },
      { statId: 's2', delta: 1, source: 'movement' },
    ]);
  });

  it('bosses earn +1, and difficulty ≥ 4 earns another +1', () => {
    expect(statDeltasForOutcome(stats, { category: 'deep_work', isBoss: true })[0].delta).toBe(2);
    expect(statDeltasForOutcome(stats, { category: 'deep_work', isBoss: true, difficulty: 5 })[0].delta).toBe(3);
  });

  it('difficulty ≥ 4 adds one', () => {
    const hard = statDeltasForOutcome(stats, { category: 'deep_work', difficulty: 5 });
    expect(hard[0].delta).toBe(2);
  });

  it('no match, no delta', () => {
    expect(statDeltasForOutcome(stats, { category: 'cooking', needTag: 'joy' })).toEqual([]);
  });
});

describe('verifyTitleEvidence', () => {
  const corpus = [
    'ran 3k before sunrise every weekday this month',
    'never missed a morning session even on launch week',
    'morning run streak of 21 days',
  ];

  it('accepts evidence grounded in the corpus', () => {
    const r = verifyTitleEvidence('never missed a morning run in 21 days', corpus);
    expect(r.ok).toBe(true);
    expect(r.coverage).toBeGreaterThanOrEqual(0.6);
  });

  it('rejects thin evidence', () => {
    const r = verifyTitleEvidence('great', corpus);
    expect(r.ok).toBe(false);
  });

  it('rejects evidence not present in history', () => {
    const r = verifyTitleEvidence('sailed across the atlantic solo twice', corpus);
    expect(r.ok).toBe(false);
    expect(r.missing.length).toBeGreaterThan(0);
  });
});

describe('codex set rules', () => {
  const item = (name: string, rarity: 'common' | 'rare' | 'epic' | 'legendary', source: 'gate' | 'streak' | 'boss' | 'milestone' | 'achievement') =>
    ({ name, rarity, source });

  const valid: CodexSetProposal = {
    name: 'The Dawn Mile',
    size: 6,
    items: [
      item('Ember Anklet', 'common', 'gate'),
      item('First Light Charm', 'rare', 'gate'),
      item('Sunrise Vow', 'rare', 'streak'),
      item('Dawnrunner Sigil', 'epic', 'boss'),
      item('Meridian Arc', 'epic', 'milestone'),
      item('The Alwayssun', 'legendary', 'achievement'),
    ],
  };

  it('accepts a well-formed set', () => {
    expect(validateCodexSetProposal(valid).issues).toEqual([]);
  });

  it('rejects all-gate sets (pure luck)', () => {
    const s: CodexSetProposal = {
      ...valid,
      items: valid.items.map((i) => ({ ...i, source: 'gate' as const })),
    };
    const r = validateCodexSetProposal(s);
    expect(r.ok).toBe(false);
    expect(r.issues.join(' ')).toMatch(/deterministic/i);
  });

  it('rejects a gate-sourced legendary', () => {
    const s: CodexSetProposal = {
      ...valid,
      items: valid.items.map((i) => (i.rarity === 'legendary' ? { ...i, source: 'gate' as const } : i)),
    };
    const r = validateCodexSetProposal(s);
    expect(r.ok).toBe(false);
    expect(r.issues.join(' ')).toMatch(/Legendary/);
  });

  it('rejects wrong size and duplicate names', () => {
    const small = validateCodexSetProposal({ ...valid, size: 5, items: valid.items.slice(0, 5) });
    expect(small.ok).toBe(false);
    const dup = validateCodexSetProposal({
      ...valid,
      items: [...valid.items.slice(0, 5), { ...valid.items[0], rarity: 'common' }],
    });
    expect(dup.issues.join(' ')).toMatch(/Duplicate/);
  });

  it('isSetComplete requires every item earned', () => {
    expect(isSetComplete([{ earnedAt: 1 }, { earnedAt: 2 }])).toBe(true);
    expect(isSetComplete([{ earnedAt: 1 }, {}])).toBe(false);
    expect(isSetComplete([])).toBe(false);
  });
});

describe('class changes', () => {
  it('requires level, stats and cooldown', () => {
    expect(canChangeClass({ level: 9, statCount: 3, weeksSinceLastChange: null }).allowed).toBe(false);
    expect(canChangeClass({ level: 10, statCount: 2, weeksSinceLastChange: null }).allowed).toBe(false);
    expect(canChangeClass({ level: 10, statCount: 3, weeksSinceLastChange: 2 }).allowed).toBe(false);
    expect(canChangeClass({ level: 10, statCount: 3, weeksSinceLastChange: 4 }).allowed).toBe(true);
    expect(canChangeClass({ level: 12, statCount: 4, weeksSinceLastChange: null }).allowed).toBe(true);
  });
});

describe('weeksSinceLastStat', () => {
  const now = Date.UTC(2026, 5, 1);
  it('returns Infinity with no stats', () => {
    expect(weeksSinceLastStat([], now)).toBe(Number.POSITIVE_INFINITY);
  });
  it('counts whole weeks since the latest stat', () => {
    expect(weeksSinceLastStat([now - 3 * week, now - 10 * week], now)).toBe(3);
  });
});
