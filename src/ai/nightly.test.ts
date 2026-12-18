import { createInMemoryFs } from './memory/fs';
import { seedCoreMemory } from './memory/seed';
import { freshTestDb } from '../data/testUtils';
import { runNightlyPlan } from './nightly';
import { VALID_PLAN } from '../engine/plan/fixtures';
import type { ChatRequest, ChatResult } from './provider/types';
import { ProviderError } from './provider/types';
import { createIntelligence } from '../intelligence/service';
import { DaysRepo } from '../data/repositories/days';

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

const now = new Date(2026, 11, 13, 10, 0, 0);

async function setup() {
  const db = freshTestDb();
  const fsMemory = createInMemoryFs();
  await seedCoreMemory(fsMemory);
  return { db, fsMemory };
}

describe('runNightlyPlan', () => {
  it('submits a valid plan, persists it, logs the run and updates MAP', async () => {
    const { db, fsMemory } = await setup();
    const provider = scriptedProvider([
      {
        toolCalls: [toolCall('read_file', { path: 'user/patterns.md' })],
        finishReason: 'tool_calls',
      },
      { toolCalls: [toolCall('submit_plan', VALID_PLAN)], finishReason: 'tool_calls' },
    ]);

    const out = await runNightlyPlan({
      db,
      provider,
      fs: fsMemory,
      now,
      seed: 'test-seed-1',
      digestText: 'days_missed: 0',
    });

    expect(out.status).toBe('submitted');
    expect(out.attempts).toBe(1);
    expect(out.tokens.totalTokens).toBe(30);

    const planRow = db.first<{ id: string; source: string; status: string }>(
      'SELECT id, source, status FROM plans WHERE id = ?',
      [VALID_PLAN.planId],
    );
    expect(planRow?.status).toBe('active');

    const run = db.first<{ status: string; tokens_in: number; tokens_out: number }>(
      "SELECT status, tokens_in, tokens_out FROM ai_runs WHERE kind = 'nightly'",
    );
    expect(run?.status).toBe('success');
    expect(run?.tokens_in).toBe(20);
    expect(run?.tokens_out).toBe(10);

    expect(await fsMemory.read('MAP.md')).toContain('core/identity.md');
    expect(await fsMemory.read('ops/decisions.log')).toContain('Nightly plan');
  });

  it('feeds validation errors back so the model can fix its plan', async () => {
    const { db, fsMemory } = await setup();
    const provider = scriptedProvider([
      { toolCalls: [toolCall('submit_plan', { planId: 'broken' })], finishReason: 'tool_calls' },
      { toolCalls: [toolCall('submit_plan', VALID_PLAN)], finishReason: 'tool_calls' },
    ]);

    const out = await runNightlyPlan({
      db,
      provider,
      fs: fsMemory,
      now,
      seed: 'test-seed-2',
      digestText: 'days_missed: 0',
    });

    expect(out.status).toBe('submitted');
    expect(provider.calls).toHaveLength(2);
    // The second request must carry the validator feedback in the transcript.
    const secondMessages = provider.calls[1]!.messages;
    const feedback = secondMessages.find(
      (m) => typeof m.content === 'string' && m.content.includes('planId'),
    );
    expect(feedback).toBeTruthy();
  });

  it('falls back to the fallback plan when the provider keeps failing', async () => {
    const { db, fsMemory } = await setup();
    const provider = scriptedProvider([new ProviderError('server', 'boom', 500, true)]);

    const out = await runNightlyPlan({
      db,
      provider,
      fs: fsMemory,
      now,
      seed: 'test-seed-3',
      digestText: 'days_missed: 2',
    });

    expect(out.status).toBe('fallback');
    const plan = db.first<{ source: string }>(
      'SELECT source FROM plans ORDER BY created_at DESC LIMIT 1',
    );
    expect(plan?.source).toBe('fallback');
    const run = db.first<{ status: string; error: string | null }>(
      "SELECT status, error FROM ai_runs WHERE kind = 'nightly'",
    );
    expect(run?.status).toBe('fallback');
  });

  it('puts a same-day close, tags and relevant retrieved memory into the provider prompt', async () => {
    const { db, fsMemory } = await setup();
    const days = new DaysRepo(db);
    // Complete Day closes and plans while the app-day is still today.
    days.ensure('2026-12-13');
    days.markClosed('2026-12-13', {
      state: 'closed',
      closedAt: now.getTime() - 3600000,
      debriefJson: JSON.stringify({ mood: 'off', note: 'ran 3k, knee felt off' }),
    });
    await fsMemory.write(
      'user/patterns.md',
      '<!-- description: observed patterns -->\nKnee pain changes which running plan is appropriate.',
    );
    const provider = scriptedProvider([
      { toolCalls: [toolCall('submit_plan', VALID_PLAN)], finishReason: 'tool_calls' },
    ]);
    const intelligence = createIntelligence({
      db,
      fs: fsMemory,
      enabled: () => false,
      now: () => now.getTime(),
    });

    const out = await runNightlyPlan({
      db,
      provider,
      fs: fsMemory,
      intelligence,
      now,
      seed: 'semantic',
    });

    expect(out.status).toBe('submitted');
    const prompt = provider.calls[0]?.messages[1]?.content;
    expect(typeof prompt).toBe('string');
    expect(prompt).toContain('note_tags: fatigue, injury');
    expect(prompt).toContain('# Retrieved memory');
    expect(prompt).toContain('Knee pain changes which running plan is appropriate.');
  });

  it('refuses to start while another nightly run holds the lock', async () => {
    const { db, fsMemory } = await setup();
    db.run(
      `INSERT INTO ai_runs (id, kind, started_at, model, tokens_in, tokens_out, status) VALUES ('run-x', 'nightly', ?, NULL, 0, 0, 'running')`,
      [now.getTime()],
    );
    const provider = scriptedProvider([
      { toolCalls: [toolCall('submit_plan', VALID_PLAN)], finishReason: 'tool_calls' },
    ]);
    const out = await runNightlyPlan({
      db,
      provider,
      fs: fsMemory,
      now,
      seed: 's',
      digestText: 'days_missed: 0',
    });
    expect(out.status).toBe('already_running');
    expect(provider.calls).toHaveLength(0);
  });

  it('reclaims a stale running row and proceeds', async () => {
    const { db, fsMemory } = await setup();
    db.run(
      `INSERT INTO ai_runs (id, kind, started_at, model, tokens_in, tokens_out, status) VALUES ('run-stale', 'nightly', ?, NULL, 0, 0, 'running')`,
      [now.getTime() - 2 * 60 * 60 * 1000],
    );
    const provider = scriptedProvider([
      { toolCalls: [toolCall('submit_plan', VALID_PLAN)], finishReason: 'tool_calls' },
    ]);
    const out = await runNightlyPlan({
      db,
      provider,
      fs: fsMemory,
      now,
      seed: 's',
      digestText: 'days_missed: 0',
    });
    expect(out.status).toBe('submitted');
    const stale = db.first<{ status: string }>("SELECT status FROM ai_runs WHERE id = 'run-stale'");
    expect(stale?.status).toBe('failed');
  });
});
