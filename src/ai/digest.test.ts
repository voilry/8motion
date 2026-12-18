import { buildDigest, USAGE_CATEGORIES } from './digest';

const base = {
  date: '2026-12-12',
  daysMissed: 0,
  outcomes: [
    { title: 'Read 10 pages', outcome: 'completed' as const, effortMin: 12, predictedP: 0.7 },
    { title: 'Run 1k', outcome: 'partial' as const, effortMin: 4, predictedP: 0.6 },
    { title: 'Cold call mom', outcome: 'declined' as const },
  ],
};

describe('buildDigest', () => {
  it('renders the golden shape', () => {
    const out = buildDigest(base);
    expect(out).toBe(
      [
        '# Day digest — 2026-12-12',
        'days_missed: 0',
        'quests:',
        '- [completed] Read 10 pages (12m, predicted 0.70)',
        '- [partial] Run 1k (4m, predicted 0.60)',
        '- [declined] Cold call mom',
      ].join('\n'),
    );
  });

  it('marks an entirely missed day', () => {
    const out = buildDigest({ date: '2026-12-12', daysMissed: 3, outcomes: [] });
    expect(out).toContain('days_missed: 3');
    expect(out).toContain('quests: none attempted');
  });

  it('includes debrief mood and note, sanitized', () => {
    const out = buildDigest({
      ...base,
      mood: 'tired',
      note: '  knee\nhurt   on\nstairs  ',
    });
    expect(out).toContain('debrief: mood=tired; note="knee hurt on stairs"');
  });

  it('includes only known on-device note tags, sorted and deduplicated', () => {
    const out = buildDigest({
      ...base,
      note: 'ran 3k, knee felt off',
      noteTags: ['fatigue', 'injury', 'fatigue', 'not_a_real_label'],
    });
    expect(out).toContain('note_tags: fatigue, injury');
    expect(out).not.toContain('not_a_real_label');
  });

  it('renders usage only as allowlisted aggregated categories', () => {
    const out = buildDigest({
      ...base,
      usageOptedIn: true,
      usage: [
        { category: 'social', minutes: 34 },
        { category: 'Instagram', minutes: 99 }, // not in allowlist: dropped
        { category: 'com.whatsapp', minutes: 50 }, // looks like a package: dropped
        { category: 'video', minutes: 22 },
      ],
    });
    expect(out).toContain('usage (opt-in): social 34m · video 22m');
    expect(out).not.toContain('Instagram');
    expect(out).not.toMatch(/whatsapp/i);
    for (const cat of USAGE_CATEGORIES) expect(cat).toBe(cat.toLowerCase());
  });

  it('refuses usage data when the user opted out', () => {
    expect(() =>
      buildDigest({ ...base, usage: [{ category: 'social', minutes: 10 }], usageOptedIn: false }),
    ).toThrow(/disabled/);
    // And absent data stays absent
    expect(buildDigest(base)).not.toContain('usage');
  });

  it('refuses health data when the user opted out', () => {
    expect(() => buildDigest({ ...base, health: { steps: 1000 }, healthOptedIn: false })).toThrow(
      /disabled/,
    );
  });

  it('renders health when opted in', () => {
    const out = buildDigest({
      ...base,
      healthOptedIn: true,
      health: { steps: 6431, sleepMinutes: 400, workouts: 1 },
    });
    expect(out).toContain('health: 6431 steps · sleep 6h 40m · 1 workout');
  });

  it('includes calibration only with enough samples', () => {
    expect(buildDigest({ ...base, calibration: { meanError: 0.12, samples: 12 } })).toContain(
      'over-predicts',
    );
    expect(buildDigest({ ...base, calibration: { meanError: 0.12, samples: 3 } })).not.toContain(
      'calibration',
    );
  });
});
