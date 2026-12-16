import { createInMemoryFs } from '../ai/memory/fs';
import { seedCoreMemory } from '../ai/memory/seed';
import { mockProvider } from '../ai/mock/mockProvider';
import { freshTestDb } from '../data/testUtils';
import { SettingsRepo } from '../data/repositories/settings';
import { ProgressRepo } from '../data/repositories/progress';
import {
  finalizeAwakening,
  loadAwakeningDraft,
  needsAwakening,
  onboardingStatus,
  saveAwakeningDraft,
} from './onboarding';

const NOW = new Date(2026, 11, 13, 10);

describe('onboarding', () => {
  it('treats a database with existing progress as a legacy, completed install', () => {
    const db = freshTestDb();
    expect(needsAwakening(db)).toBe(true);
    db.run(
      `INSERT INTO days (id, local_date, plan_id, state) VALUES ('d1', '2026-12-10', NULL, 'closed')`,
    );
    expect(onboardingStatus(db)).toEqual({ complete: true, legacyExistingUser: true });
    expect(needsAwakening(db)).toBe(false);
  });

  it('persists draft patches and resumes them defensively', () => {
    const db = freshTestDb();
    saveAwakeningDraft(db, {
      answers: { 'What have you tried?': 'Every app. Dropped them all.' },
      letter: 'Dear future me, I am writing this because I miss the work.',
      goals: ['Write two mornings a week'],
      mode: 'hard',
      persona: 'sarcastic',
      step: 4,
    });
    const loaded = loadAwakeningDraft(db);
    expect(loaded.answers['What have you tried?']).toContain('Every app');
    expect(loaded.mode).toBe('hard');
    expect(loaded.persona).toBe('sarcastic');
    expect(loaded.step).toBe(4);
  });

  it('creates the first plan, writes the letter verbatim, and marks completion once', async () => {
    const db = freshTestDb();
    const fs = createInMemoryFs();
    await seedCoreMemory(fs);
    const letter = 'Dear future me,\n\nI am writing this because I want my work to outlive me.';
    saveAwakeningDraft(db, {
      answers: {
        'What have you tried before?': 'Every app. I dropped them all.',
        'Why now?': 'I turn thirty-four.',
      },
      letter,
      goals: ['Write two mornings a week'],
      mode: 'hard',
      persona: 'sarcastic',
      step: 9,
    });

    const first = await finalizeAwakening(db, {
      now: NOW,
      boundaryHour: 4,
      provider: mockProvider,
      fs,
      seed: 'onboarding-test',
    });

    expect(first.status).toBe('completed');
    expect(first.planId).toBeTruthy();
    expect(first.reusedExistingRun).toBe(false);
    expect(first.revealDate).toBe('2026-12-14');
    expect(new SettingsRepo(db).get('reveal_pending_date')).toBe('2026-12-14');
    expect(needsAwakening(db)).toBe(false);
    expect(new ProgressRepo(db).get()).toMatchObject({ mode: 'hard', persona: 'sarcastic' });
    expect(await fs.read('user/letter.md')).toBe(letter);
    const archives = (await fs.listRecursive('user/letters')).sort();
    expect(archives).toHaveLength(1);
    expect(await fs.read(archives[0]!)).toBe(letter);
    expect(loadAwakeningDraft(db).answers).toEqual({});

    const planCount = db.first<{ n: number }>('SELECT COUNT(*) AS n FROM plans')?.n;
    // Simulate a crash after plan insertion but before the UI marked the run visible.
    saveAwakeningDraft(db, {
      answers: { 'What have you tried before?': 'Every app. I dropped them all.' },
      letter,
      goals: ['Write two mornings a week'],
      mode: 'hard',
      persona: 'sarcastic',
      step: 9,
    });
    const second = await finalizeAwakening(db, {
      now: NOW,
      boundaryHour: 4,
      provider: mockProvider,
      fs,
      seed: 'onboarding-test-retry',
    });
    expect(second.reusedExistingRun).toBe(true);
    expect(second.revealDate).toBe('2026-12-14');
    expect(second.planId).toBe(first.planId);
    expect(db.first<{ n: number }>('SELECT COUNT(*) AS n FROM plans')?.n).toBe(planCount);
  });

  it('refuses to finalize without at least one answer', async () => {
    const db = freshTestDb();
    await expect(finalizeAwakening(db, { provider: mockProvider })).rejects.toThrow(
      'Answer at least one assessment question first.',
    );
    expect(new SettingsRepo(db).get('onboarding.completed')).toBeUndefined();
  });
});
