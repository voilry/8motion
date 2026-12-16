import { createInMemoryFs } from './memory/fs';
import { seedCoreMemory } from './memory/seed';
import { freshTestDb } from '../data/testUtils';
import { runAwakening, type AwakeningInput } from './awakening';
import { VALID_PLAN } from '../engine/plan/fixtures';
import { generateMockPlan } from './mock/mockPlanner';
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
  profile_markdown:
    'A disciplined night-owl software engineer who abandons goals out of boredom, not lack of will. Has tried and dropped many systems; responds to stakes, not pep talks. Cares about craft and a quiet life.',
  needs_map: [
    {
      area: 'Competence',
      weight: 0.35,
      confidence: 0.5,
      evidence: 'chose hardest quests in assessment',
    },
    { area: 'Autonomy', weight: 0.25, confidence: 0.4, evidence: 'baulks at prescribed plans' },
    {
      area: 'Belonging',
      weight: 0.2,
      confidence: 0.3,
      evidence: 'mentioned isolation once, obliquely',
    },
    {
      area: 'Meaning',
      weight: 0.2,
      confidence: 0.4,
      evidence: 'letter: "want my work to outlive me"',
    },
  ],
  stats: [
    {
      name: 'Deep Focus',
      description: 'Uninterrupted single-task depth',
      evidence: ['quest category deep_work', 'intensity>=4'],
    },
    {
      name: 'Keeper of Promises',
      description: 'Does what was committed, visibly',
      evidence: ['quest completions', 'streak days'],
    },
    {
      name: 'Morning Bias',
      description: 'Moves important work into the first hours',
      evidence: ['time-of-day of completions'],
    },
  ],
  set: {
    name: 'The Dawn Mile',
    theme: 'first steps and thresholds',
    items: [
      {
        name: 'Ember Anklet',
        rarity: 'common',
        flavor: 'Worn on the first stride.',
        source: 'streak',
      },
      {
        name: 'First Light Sigil',
        rarity: 'common',
        flavor: 'For finishing before sunrise.',
        source: 'milestone',
      },
      {
        name: 'Threshold Cord',
        rarity: 'rare',
        flavor: 'Tied to the door you finally walked through.',
        source: 'achievement',
      },
      {
        name: 'Gloam Lantern',
        rarity: 'rare',
        flavor: 'For the hour before the world wakes.',
        source: 'gate',
      },
      { name: 'Mile of Dawn', rarity: 'epic', flavor: 'The first honest mile.', source: 'gate' },
      {
        name: 'Sunrise Ascendant',
        rarity: 'legendary',
        flavor: 'Thirty mornings. No misses. The sun approves.',
        source: 'streak',
      },
    ],
  },
  plan: VALID_PLAN,
};

const input: AwakeningInput = {
  answers: {
    'What have you tried before?': 'Every app. Dropped them all.',
    'Why now?': 'Turning 34.',
  },
  letter: 'Dear future me, I am writing this because...',
  mode: 'standard',
  persona: 'default',
  goals: ['Run a sub-25 5k', 'Write two mornings a week'],
};

const now = new Date(2026, 11, 13, 10, 0, 0);

async function setup() {
  const db = freshTestDb();
  const fsMemory = createInMemoryFs();
  await seedCoreMemory(fsMemory);
  return { db, fsMemory };
}

describe('runAwakening', () => {
  it('completes and persists everything on the happy path', async () => {
    const { db, fsMemory } = await setup();
    const provider = scriptedProvider([
      { toolCalls: [toolCall('submit_awakening', validPayload)], finishReason: 'tool_calls' },
    ]);

    const out = await runAwakening({
      db,
      provider,
      fs: fsMemory,
      input,
      now,
      seed: 'awak-test',
      forDates: VALID_PLAN.forDates,
    });

    expect(out.status).toBe('completed');
    expect(out.statsCreated).toHaveLength(3);
    expect(out.setCreated).toBeTruthy();

    // Memory files
    const profile = await fsMemory.read('user/profile.md');
    expect(profile).toContain('Needs map');
    expect(profile).toContain('Competence');
    const statsFile = await fsMemory.read('world/stats.md');
    expect(statsFile).toContain('Deep Focus');
    const goals = await fsMemory.read('user/goals.md');
    expect(goals).toContain('sub-25 5k');

    // SQLite rows
    expect(db.all('SELECT * FROM stats')).toHaveLength(3);
    expect(db.all('SELECT * FROM codex_sets')).toHaveLength(1);
    expect(db.all('SELECT * FROM codex_items')).toHaveLength(6);
    const plan = db.first<{ id: string }>('SELECT id FROM plans');
    expect(plan?.id).toBe(VALID_PLAN.planId);

    const run = db.first<{ status: string }>("SELECT status FROM ai_runs WHERE kind = 'awakening'");
    expect(run?.status).toBe('success');
  });

  it('submits a validated two-day plan for the requested dates', async () => {
    const { db, fsMemory } = await setup();
    const twoDays = ['2026-03-16', '2026-03-17'];
    const twoDayPlan = generateMockPlan({
      forDates: twoDays,
      mode: input.mode,
      persona: input.persona,
      now: now.getTime(),
      seed: 'awakening-two-days',
    });
    const provider = scriptedProvider([
      {
        toolCalls: [toolCall('submit_awakening', { ...validPayload, plan: twoDayPlan })],
        finishReason: 'tool_calls',
      },
    ]);

    const out = await runAwakening({
      db,
      provider,
      fs: fsMemory,
      input,
      now,
      seed: 'awak-test-two',
      forDates: twoDays,
    });

    expect(out.status).toBe('completed');
    expect(
      provider.calls[0]!.messages.some(
        (m) =>
          typeof m.content === 'string' && m.content.includes('Plan dates: 2026-03-16, 2026-03-17'),
      ),
    ).toBe(true);
    expect(db.all<{ for_dates_json: string }>('SELECT for_dates_json FROM plans')).toEqual([
      { for_dates_json: JSON.stringify(twoDays) },
    ]);
  });

  it('rejects a plan whose mode does not match the selected mode', async () => {
    const { db, fsMemory } = await setup();
    const wrong = { ...VALID_PLAN, mode: 'hard' };
    const provider = scriptedProvider([
      {
        toolCalls: [toolCall('submit_awakening', { ...validPayload, plan: wrong })],
        finishReason: 'tool_calls',
      },
      {
        toolCalls: [toolCall('submit_awakening', { ...validPayload, plan: wrong })],
        finishReason: 'tool_calls',
      },
      {
        toolCalls: [toolCall('submit_awakening', { ...validPayload, plan: wrong })],
        finishReason: 'tool_calls',
      },
    ]);

    const out = await runAwakening({
      db,
      provider,
      fs: fsMemory,
      input,
      now,
      seed: 'awak-test-mode',
      forDates: VALID_PLAN.forDates,
    });

    expect(out.status).toBe('fallback');
    expect(provider.calls.length).toBeGreaterThan(0);
    expect(
      provider.calls[1]!.messages.some(
        (m) => typeof m.content === 'string' && m.content.includes('plan.mode must be standard'),
      ),
    ).toBe(true);
    const stored = db.first<{ mode: string }>('SELECT plan_json FROM plans');
    expect(stored).toBeTruthy();
  });

  it('retains mode and persona in the fallback plan after provider failure', async () => {
    const { db, fsMemory } = await setup();
    const provider = scriptedProvider([new ProviderError('server', 'boom', 500, true)]);
    const out = await runAwakening({
      db,
      provider,
      fs: fsMemory,
      input: { ...input, mode: 'no_mercy', persona: 'sarcastic' },
      now,
      seed: 'awak-test-fallback-mode',
      forDates: VALID_PLAN.forDates,
    });

    expect(out.status).toBe('fallback');
    const row = db.first<{ plan_json: string }>('SELECT plan_json FROM plans');
    const plan = JSON.parse(row!.plan_json) as typeof VALID_PLAN;
    expect(plan.mode).toBe('no_mercy');
    expect(plan.persona).toBe('sarcastic');
  });

  it('rejects an invalid payload, then accepts the fixed one', async () => {
    const { db, fsMemory } = await setup();
    const bad = structuredClone(validPayload);
    (bad.needs_map[0] as { weight: number }).weight = 5; // weights no longer sum to ~1
    const provider = scriptedProvider([
      { toolCalls: [toolCall('submit_awakening', bad)], finishReason: 'tool_calls' },
      { toolCalls: [toolCall('submit_awakening', validPayload)], finishReason: 'tool_calls' },
    ]);
    const out = await runAwakening({
      db,
      provider,
      fs: fsMemory,
      input,
      now,
      seed: 'awak-test-2',
      forDates: VALID_PLAN.forDates,
    });
    expect(out.status).toBe('completed');
    expect(provider.calls).toHaveLength(2);
    const feedback = provider.calls[1]!.messages.find(
      (m) => typeof m.content === 'string' && m.content.includes('weights'),
    );
    expect(feedback).toBeTruthy();
  });

  it('falls back to the fallback plan when the provider dies', async () => {
    const { db, fsMemory } = await setup();
    const provider = scriptedProvider([new ProviderError('server', 'boom', 500, true)]);
    const out = await runAwakening({
      db,
      provider,
      fs: fsMemory,
      input,
      now,
      seed: 'awak-test-3',
      forDates: VALID_PLAN.forDates,
    });
    expect(out.status).toBe('fallback');
    const plan = db.first<{ source: string }>(
      'SELECT source FROM plans ORDER BY created_at DESC LIMIT 1',
    );
    expect(plan?.source).toBe('fallback');
    expect(db.all('SELECT * FROM stats')).toHaveLength(0);
  });

  it('refuses to run twice concurrently', async () => {
    const { db, fsMemory } = await setup();
    db.run(
      `INSERT INTO ai_runs (id, kind, started_at, model, tokens_in, tokens_out, status) VALUES ('run-a', 'awakening', ?, NULL, 0, 0, 'running')`,
      [now.getTime()],
    );
    const provider = scriptedProvider([
      { toolCalls: [toolCall('submit_awakening', validPayload)], finishReason: 'tool_calls' },
    ]);
    const out = await runAwakening({
      db,
      provider,
      fs: fsMemory,
      input,
      now,
      seed: 'awak-test-4',
      forDates: VALID_PLAN.forDates,
    });
    expect(out.status).toBe('already_running');
    expect(provider.calls).toHaveLength(0);
  });
});
