import {
  FROZEN_BASE,
  FROZEN_BASE_SHA256,
  stablePrefix,
  stablePrefixSha256,
  personaBlock,
  modeBlock,
  buildUserMessage,
  buildSnapshot,
  estimateTokens,
} from './index';
import type { ProgressRow } from '../../data/repositories/progress';

const progress: ProgressRow = {
  level: 4,
  xpIntoLevel: 120,
  totalBankedXp: 812,
  rank: 'D',
  streak: 9,
  bestStreak: 12,
  lastOpenedDate: '2026-12-12',
  shields: 1,
  worldPhase: 'growth',
  weeksSinceStat: 2,
  mode: 'standard',
  persona: 'default',
  modeLockedUntil: null,
  planLengthDays: 7,
  weeklyPenaltyRatio: 0,
  weeklyPenaltyWeek: null,
  rankDroppedWeek: null,
  keyQuestsSinceKey: 1,
};

describe('frozen prefix', () => {
  it('is byte-stable across runs (pinned hash)', () => {
    // If this fails, the frozen prefix changed — update FROZEN_BASE only with
    // intent, and re-pin the hash. This is the prompt-cache contract.
    expect(FROZEN_BASE_SHA256).toBe(
      'f4fd26ef87b79e08fac3f942e71b87a91bb26c3fead396d30beb652c44d710e9',
    );
    expect(stablePrefixSha256('default', 'standard')).toBe(
      '127edd5578aafd90a024368b9205eb08118b678609551ca9407266c9454b8435',
    );
    expect(stablePrefixSha256('sarcastic', 'hard')).toBe(
      '0719e0ec0b1e0e3721283bcbb340cdea22ee815ca05ef6325e947bb2dd7852f5',
    );
    expect(stablePrefixSha256('cute', 'no_mercy')).toBe(
      '789e4a5e72c4020c4b8982db159cae78f0f56d399e2d6707527c496d7fff0e9a',
    );
  });

  it('contains identity, rules and the tool contract, nothing user-specific', () => {
    expect(FROZEN_BASE).toContain('You are the System');
    expect(FROZEN_BASE).toContain('Safety floor');
    expect(FROZEN_BASE).toContain('Tool contract');
    expect(FROZEN_BASE).not.toContain('level 4');
    expect(FROZEN_BASE).not.toContain('SNAPSHOT_MARKER');
    expect(FROZEN_BASE).not.toContain('2026-12-');
  });

  it('persona and mode blocks are deterministic and actually differ', () => {
    expect(personaBlock('cute')).toBe(personaBlock('cute'));
    expect(personaBlock('cute')).not.toBe(personaBlock('sarcastic'));
    expect(modeBlock('no_mercy')).toContain('50%');
    expect(modeBlock('standard')).toContain('75%');
    expect(stablePrefix('cute', 'no_mercy')).toBe(stablePrefix('cute', 'no_mercy'));
  });

  it('stays small enough to be a cheap cached prefix', () => {
    expect(estimateTokens(stablePrefix('default', 'standard'))).toBeLessThan(2600);
  });
});

describe('buildUserMessage', () => {
  const base = {
    task: 'Plan tomorrow (2026-12-14).',
    map: '- core/identity.md — who the System is',
    snapshot: 'level 4 (D) · streak 9',
  };

  it('assembles the variable sections in order', () => {
    const msg = buildUserMessage({
      ...base,
      digest: 'went well',
      snippets: [{ path: 'user/patterns.md', excerpt: 'morning person' }],
    });
    const task = msg.indexOf('# Task');
    const map = msg.indexOf('# MAP');
    const snap = msg.indexOf('# State snapshot');
    const digest = msg.indexOf('# Recent digest');
    const snippets = msg.indexOf('# Retrieved memory');
    expect(task).toBeLessThan(map);
    expect(map).toBeLessThan(snap);
    expect(snap).toBeLessThan(digest);
    expect(digest).toBeLessThan(snippets);
    expect(msg).toContain('user/patterns.md');
  });

  it('omits absent optional sections', () => {
    const msg = buildUserMessage(base);
    expect(msg).not.toContain('# Recent digest');
    expect(msg).not.toContain('# Retrieved memory');
    expect(msg).not.toContain('# Extra context');
  });

  it('drops optional snippets rather than overflowing an otherwise valid prompt', () => {
    const baseline = buildUserMessage({ ...base, digest: 'x'.repeat(23_000) });
    const padding = 24_000 - baseline.length - 10;
    const input = { ...base, digest: 'x'.repeat(23_000 + padding) };
    const withoutSnippets = buildUserMessage(input);
    expect(withoutSnippets).toHaveLength(23_990);

    const withSnippets = buildUserMessage({
      ...input,
      snippets: [{ path: 'user/patterns.md', excerpt: 'x'.repeat(700) }],
    });
    expect(withSnippets).toBe(withoutSnippets);
    expect(withSnippets).not.toContain('# Retrieved memory');
  });

  it('throws when the message exceeds the cap (under-compaction guard)', () => {
    expect(() => buildUserMessage({ ...base, snapshot: 'x'.repeat(25_000) })).toThrow(/Compact/);
    expect(() =>
      buildUserMessage({ ...base, snapshot: 'x'.repeat(25_000), maxChars: 100_000 }),
    ).not.toThrow();
  });
});

describe('buildSnapshot', () => {
  it('renders the key facts compactly', () => {
    const out = buildSnapshot({
      progress,
      wallet: { xp: 500, gold: 120, keys: 2, shards: 5 },
      day: null,
      lastDaySummary: 'closed early, 4/5 quests',
      calibration: { meanError: 0.08, samples: 12 },
      budgetsRemaining: { nudges: 3, interrupts: 2 },
    });
    expect(out).toContain('level 4 (D)');
    expect(out).toContain('streak 9 (best 12)');
    expect(out).toContain('2 keys');
    expect(out).toContain('today: no day row yet');
    expect(out).toContain('over-predicts');
    expect(out).toContain('nudges=3');
  });

  it('omits calibration when samples are too few', () => {
    const out = buildSnapshot({
      progress,
      wallet: { xp: 0, gold: 0, keys: 0, shards: 0 },
      day: null,
      calibration: { meanError: 0.9, samples: 2 },
    });
    expect(out).not.toContain('calibration');
  });
});
