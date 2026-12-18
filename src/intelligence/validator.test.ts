import { VALID_PLAN } from '../engine/plan/fixtures';
import { freshTestDb } from '../data/testUtils';
import { createIntelligence } from './service';
import { validatePlanWithIntelligence } from './validator';

const NOW = new Date(2026, 11, 18, 12).getTime();

describe('embedding anti-repetition adapter', () => {
  it('rejects a near-duplicate quest through similarityToRecent', async () => {
    const intelligence = createIntelligence({
      db: freshTestDb(),
      enabled: () => false,
      now: () => NOW,
    });
    await intelligence.indexText(
      'quest',
      'recent-walk',
      'Walk before the world wakes. Walk 20 minutes before 08:30',
      NOW - 86400000,
    );
    const result = await validatePlanWithIntelligence(
      VALID_PLAN,
      { restedYesterday: true },
      intelligence,
      NOW,
    );
    expect(result.issues.some((issue) => issue.code === 'ANTI_REPETITION')).toBe(true);
  });

  it('preserves raw forbidden-reward scanning while using embeddings', async () => {
    const intelligence = createIntelligence({
      db: freshTestDb(),
      enabled: () => false,
      now: () => NOW,
    });
    const raw = JSON.parse(JSON.stringify(VALID_PLAN)) as any;
    raw.quests[0].xp = 500;
    const result = await validatePlanWithIntelligence(
      raw,
      { restedYesterday: true },
      intelligence,
      NOW,
    );
    expect(result.issues.some((issue) => issue.code === 'REWARD_FIELD_FORBIDDEN')).toBe(true);
  });

  it('passes when recent quests are different', async () => {
    const intelligence = createIntelligence({
      db: freshTestDb(),
      enabled: () => false,
      now: () => NOW,
    });
    await intelligence.indexText(
      'quest',
      'recent-sleep',
      'Stretch hips before bed',
      NOW - 86400000,
    );
    const result = await validatePlanWithIntelligence(
      VALID_PLAN,
      { restedYesterday: true },
      intelligence,
      NOW,
    );
    expect(result.issues.some((issue) => issue.code === 'ANTI_REPETITION')).toBe(false);
  });
});
