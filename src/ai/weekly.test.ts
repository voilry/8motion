import { createInMemoryFs } from './memory/fs';
import { seedCoreMemory } from './memory/seed';
import { freshTestDb } from '../data/testUtils';
import { runWeeklyReview } from './weekly';
import { compilePlan } from '../engine/plan/compile';
import { VALID_PLAN } from '../engine/plan/fixtures';
import { PlansRepo } from '../data/repositories/plans';
import { ProviderError } from './provider/types';
import type { ChatRequest, ChatResult } from './provider/types';

const usage = { promptTokens: 10, completionTokens: 5, totalTokens: 15 };
const resultOf = (partial: Partial<ChatResult>): ChatResult => ({
  content: null,
  toolCalls: [],
  finishReason: 'stop',
  usage,
  model: 'fake-model',
  ...partial,
});

const toolCall = (name: string, args: unknown, id = 'call_1') => ({
  id,
  type: 'function' as const,
  function: { name, arguments: JSON.stringify(args) },
});

function scriptedProvider(script: Array<Partial<ChatResult> | Error>) {
  const calls: ChatRequest[] = [];
  let i = 0;
  return {
    calls,
    chat: async (req: ChatRequest): Promise<ChatResult> => {
      calls.push(req);
      const next = script[Math.min(i, script.length - 1)]!;
      i += 1;
      if (next instanceof Error) throw next;
      return resultOf(next);
    },
  };
}

const validPayload = {
  patterns_markdown:
    'Morning person. Ships before 9am or not at all. Avoids deep work right after social events. Responds to stakes, not pep talks. Weekends blur without a plan.',
  needs_map: [
    { area: 'Competence', weight: 0.35, confidence: 0.6, evidence: 'chose hardest quests' },
    { area: 'Autonomy', weight: 0.25, confidence: 0.5, evidence: 'bristles at prescriptive plans' },
    { area: 'Belonging', weight: 0.2, confidence: 0.4, evidence: 'skipped social quests twice' },
    { area: 'Meaning', weight: 0.2, confidence: 0.4, evidence: 'letter: work must matter' },
  ],
  stat_proposals: [
    { name: 'Deep Focus', description: 'Uninterrupted single-task depth', evidence: ['quest category deep_work'] },
  ],
  title_proposals: [] as Array<{ name: string; description: string; evidence: string }>,
  notes: 'Steady week.',
};

const now = new Date(2026, 11, 13, 10, 0, 0);

async function setup(opts: { withCompletedQuest?: boolean } = {}) {
  const db = freshTestDb();
  const fsMemory = createInMemoryFs();
  await seedCoreMemory(fsMemory);
  if (opts.withCompletedQuest) {
    const compiled = compilePlan(VALID_PLAN);
    new PlansRepo(db).insertCompiled(VALID_PLAN, compiled);
    db.run(`UPDATE quests SET state = 'completed', title = 'sunrise sprint ritual' WHERE id = (SELECT id FROM quests ORDER BY rowid LIMIT 1)`);
  }
  await fsMemory.write(
    'user/profile.md',
    '<!-- description: who the user is -->\n# Profile\n\nBody text.\n\n## Needs map\n\n- **Health** — weight 0.50 · confidence 0.3 — guess\n',
  );
  await fsMemory.write(
    'user/patterns.md',
    '<!-- description: observed behavior patterns, rewritten weekly -->\n# Patterns\n\nOld stale patterns.\n',
  );
  return { db, fsMemory };
}

describe('runWeeklyReview', () => {
  it('rewrites patterns, retunes the needs map, creates one stat, and logs everything', async () => {
    const { db, fsMemory } = await setup({ withCompletedQuest: true });
    const provider = scriptedProvider([
      { toolCalls: [toolCall('submit_review', validPayload)], finishReason: 'tool_calls' },
    ]);

    const out = await runWeeklyReview({ db, provider, fs: fsMemory, now });

    expect(out.status).toBe('completed');
    expect(out.statsCreated).toEqual(['Deep Focus']);
    expect(out.needsMapUpdated).toBe(true);
    expect(out.patternsRewritten).toBe(true);

    const patterns = await fsMemory.read('user/patterns.md');
    expect(patterns).toContain('Morning person');
    expect(patterns).not.toContain('Old stale patterns');
    expect(patterns.startsWith('<!-- description:')).toBe(true);

    const profile = await fsMemory.read('user/profile.md');
    expect(profile).toContain('Competence');
    expect(profile).not.toContain('weight 0.50 · confidence 0.3');

    const stats = db.all<{ name: string }>('SELECT name FROM stats');
    expect(stats.map((s) => s.name)).toEqual(['Deep Focus']);

    const run = db.first<{ status: string }>("SELECT status FROM ai_runs WHERE kind = 'weekly'");
    expect(run?.status).toBe('success');
    expect(await fsMemory.read('ops/decisions.log')).toContain('Weekly review');
  });

  it('rejects an over-budget patterns rewrite and accepts the compacted one', async () => {
    const { db, fsMemory } = await setup();
    const bloated = { ...validPayload, patterns_markdown: `fluff ${'x'.repeat(9000)}`, stat_proposals: [] };
    const provider = scriptedProvider([
      { toolCalls: [toolCall('submit_review', bloated)], finishReason: 'tool_calls' },
      { toolCalls: [toolCall('submit_review', { ...validPayload, stat_proposals: [] })], finishReason: 'tool_calls' },
    ]);
    const out = await runWeeklyReview({ db, provider, fs: fsMemory, now });
    expect(out.status).toBe('completed');
    expect(provider.calls).toHaveLength(2);
    const feedback = provider.calls[1]!.messages.find(
      (m) => typeof m.content === 'string' && m.content.includes('patterns_markdown'),
    );
    expect(feedback).toBeTruthy();
    // Over-budget content never hit disk
    expect(await fsMemory.read('user/patterns.md')).not.toContain('xxxxx');
  });

  it('refuses a second stat within the same week', async () => {
    const { db, fsMemory } = await setup();
    // Seed a stat created just now (within the 7-day window).
    db.run(
      "INSERT INTO stats (id, name, description, evidence_json, value, created_at) VALUES ('s1', 'Old Stat', 'd', '[]', 0, ?)",
      [now.getTime()],
    );
    const provider = scriptedProvider([
      { toolCalls: [toolCall('submit_review', validPayload)], finishReason: 'tool_calls' },
      { toolCalls: [toolCall('submit_review', { ...validPayload, stat_proposals: [] })], finishReason: 'tool_calls' },
    ]);
    const out = await runWeeklyReview({ db, provider, fs: fsMemory, now });
    expect(out.status).toBe('completed');
    expect(out.statsCreated).toEqual([]);
    const feedback = provider.calls[1]!.messages.find(
      (m) => typeof m.content === 'string' && m.content.includes('last 7 days'),
    );
    expect(feedback).toBeTruthy();
  });

  it('rejects a title whose evidence is not grounded in history', async () => {
    const { db, fsMemory } = await setup({ withCompletedQuest: true });
    const withBadTitle = {
      ...validPayload,
      stat_proposals: [],
      title_proposals: [
        { name: 'Unicorn Tamer', description: 'Legendary beast rider', evidence: 'rode unicorn across the himalayas at dawn' },
      ],
    };
    const provider = scriptedProvider([
      { toolCalls: [toolCall('submit_review', withBadTitle)], finishReason: 'tool_calls' },
      { toolCalls: [toolCall('submit_review', { ...validPayload, stat_proposals: [] })], finishReason: 'tool_calls' },
    ]);
    const out = await runWeeklyReview({ db, provider, fs: fsMemory, now });
    expect(out.status).toBe('completed');
    const feedback = provider.calls[1]!.messages.find(
      (m) => typeof m.content === 'string' && m.content.includes('not grounded'),
    );
    expect(feedback).toBeTruthy();
    expect(db.all('SELECT * FROM titles')).toHaveLength(0);
  });

  it('grants a title when evidence matches completed-quest history', async () => {
    const { db, fsMemory } = await setup({ withCompletedQuest: true });
    const withGoodTitle = {
      ...validPayload,
      stat_proposals: [],
      title_proposals: [
        {
          name: 'Sunrise Runner',
          description: 'For the dawn loop',
          evidence: 'completed the sunrise sprint ritual more than anyone',
        },
      ],
    };
    const provider = scriptedProvider([
      { toolCalls: [toolCall('submit_review', withGoodTitle)], finishReason: 'tool_calls' },
    ]);
    const out = await runWeeklyReview({ db, provider, fs: fsMemory, now });
    expect(out.status).toBe('completed');
    expect(out.titlesGranted).toEqual(['Sunrise Runner']);
  });

  it('writes nothing when the provider dies', async () => {
    const { db, fsMemory } = await setup();
    const before = await fsMemory.read('user/patterns.md');
    const provider = scriptedProvider([new ProviderError('server', 'boom', 500, true)]);
    const out = await runWeeklyReview({ db, provider, fs: fsMemory, now });
    expect(out.status).toBe('failed');
    expect(await fsMemory.read('user/patterns.md')).toBe(before);
    expect(db.all('SELECT * FROM stats')).toHaveLength(0);
    const run = db.first<{ status: string }>("SELECT status FROM ai_runs WHERE kind = 'weekly'");
    expect(run?.status).toBe('failed');
  });
});
