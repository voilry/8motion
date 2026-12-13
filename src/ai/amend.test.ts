import { createInMemoryFs } from './memory/fs';
import { seedCoreMemory } from './memory/seed';
import { freshTestDb } from '../data/testUtils';
import { runMidDayAmend } from './amend';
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
  model: 'fake-cheap-model',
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

const now = new Date(2026, 11, 13, 13, 30, 0);
const today = '2026-12-13';

async function setup() {
  const db = freshTestDb();
  // The fixture plan is dated 2026-03-16 — clone it into today.
  const todayPlan = { ...VALID_PLAN, forDates: [today] };
  new PlansRepo(db).insertCompiled(todayPlan, compilePlan(todayPlan));
  const fsMemory = createInMemoryFs();
  await seedCoreMemory(fsMemory);
  return { db, fsMemory, planId: todayPlan.planId };
}

const amend = (ops: unknown[], rationale = 'knee is acting up') => ({ ops, rationale });

describe('runMidDayAmend', () => {
  it('shrinks a quest and mirrors it into plan_json', async () => {
    const { db, fsMemory } = await setup();
    const provider = scriptedProvider([
      { toolCalls: [toolCall('amend_plan', amend([{ op: 'shrink_effort', quest_key: 'floor-2', minutes: 30 }]))], finishReason: 'tool_calls' },
    ]);
    const out = await runMidDayAmend(
      { db, provider, fs: fsMemory, wakesUsedToday: 0, now },
      { reason: 'injury', note: 'knee twinge' },
    );
    expect(out.status).toBe('amended');
    expect(out.appliedOps).toBe(1);
    const row = db.first<{ effort_min: number }>("SELECT effort_min FROM quests WHERE local_key = 'floor-2'");
    expect(row?.effort_min).toBe(30);
    const planRow = db.first<{ plan_json: string; status: string }>('SELECT plan_json, status FROM plans');
    expect(planRow?.status).toBe('amended');
    expect(planRow?.plan_json).toContain('"effortMin":30');
    expect(await fsMemory.read('ops/decisions.log')).toContain('Mid-day amend');
  });

  it('rejects an intensity bump above the original, then accepts a legal swap', async () => {
    const { db, fsMemory } = await setup();
    const provider = scriptedProvider([
      {
        toolCalls: [
          toolCall('amend_plan', amend([
            { op: 'swap_quest', quest_key: 'floor-1', replacement: { title: 'Sprint intervals', objective: 'Run fast', effort_min: 15, intensity: 5, category: 'movement' } },
          ])),
        ],
        finishReason: 'tool_calls',
      },
      {
        toolCalls: [
          toolCall('amend_plan', amend([
            { op: 'swap_quest', quest_key: 'floor-1', replacement: { title: 'Easy walk', objective: 'Stroll 20 minutes', effort_min: 15, intensity: 2, category: 'movement' } },
          ])),
        ],
        finishReason: 'tool_calls',
      },
    ]);
    const out = await runMidDayAmend(
      { db, provider, fs: fsMemory, wakesUsedToday: 0, now },
      { reason: 'schedule change' },
    );
    expect(out.status).toBe('amended');
    const row = db.first<{ title: string; intensity: number }>("SELECT title, intensity FROM quests WHERE local_key = 'floor-1'");
    expect(row?.title).toBe('Easy walk');
    expect(row?.intensity).toBe(2);
    const feedback = provider.calls[1]!.messages.find(
      (m) => typeof m.content === 'string' && m.content.includes('intensity'),
    );
    expect(feedback).toBeTruthy();
  });

  it('refuses to drop the boss quest, then accepts a legal drop', async () => {
    const { db, fsMemory } = await setup();
    const provider = scriptedProvider([
      {
        toolCalls: [toolCall('amend_plan', amend([{ op: 'drop_quest', quest_key: 'boss-1', reason: 'no time' }]))],
        finishReason: 'tool_calls',
      },
      {
        toolCalls: [toolCall('amend_plan', amend([{ op: 'drop_quest', quest_key: 'floor-1', reason: 'moved commute' }]))],
        finishReason: 'tool_calls',
      },
    ]);
    const out = await runMidDayAmend(
      { db, provider, fs: fsMemory, wakesUsedToday: 0, now },
      { reason: 'schedule change' },
    );
    expect(out.status).toBe('amended');
    expect(db.first<{ state: string }>("SELECT state FROM quests WHERE local_key = 'boss-1'")?.state).not.toBe('expired');
    expect(db.first<{ state: string }>("SELECT state FROM quests WHERE local_key = 'floor-1'")?.state).toBe('expired');
  });

  it('rescope_day clears every open quest', async () => {
    const { db, fsMemory } = await setup();
    const provider = scriptedProvider([
      { toolCalls: [toolCall('amend_plan', amend([{ op: 'rescope_day' }], 'migraine, cannot function'))], finishReason: 'tool_calls' },
    ]);
    const out = await runMidDayAmend(
      { db, provider, fs: fsMemory, wakesUsedToday: 0, now },
      { reason: 'illness', note: 'migraine' },
    );
    expect(out.status).toBe('amended');
    const open = db.all("SELECT id FROM quests WHERE plan_id = (SELECT id FROM plans) AND state IN ('offered','accepted','in_progress')");
    expect(open).toHaveLength(0);
  });

  it('refuses to run when the daily wake budget is spent', async () => {
    const { db, fsMemory } = await setup();
    const provider = scriptedProvider([]);
    const out = await runMidDayAmend(
      { db, provider, fs: fsMemory, wakesUsedToday: 2, now },
      { reason: 'low energy' },
    );
    expect(out.status).toBe('budget_exhausted');
    expect(provider.calls).toHaveLength(0);
  });

  it('leaves the plan untouched when the provider dies', async () => {
    const { db, fsMemory } = await setup();
    const provider = scriptedProvider([new ProviderError('server', 'boom', 500, true)]);
    const before = db.first<{ plan_json: string }>('SELECT plan_json FROM plans')!.plan_json;
    const out = await runMidDayAmend(
      { db, provider, fs: fsMemory, wakesUsedToday: 0, now },
      { reason: 'schedule change' },
    );
    expect(out.status).toBe('failed');
    const after = db.first<{ plan_json: string; status: string }>('SELECT plan_json, status FROM plans')!;
    expect(after.plan_json).toBe(before);
    expect(after.status).toBe('active');
    expect(db.first<{ effort_min: number }>("SELECT effort_min FROM quests WHERE local_key = 'floor-2'")?.effort_min).toBe(45);
  });

  it('fails without corrupting anything when the model never produces a valid amendment', async () => {
    const { db, fsMemory } = await setup();
    const provider = scriptedProvider([
      { toolCalls: [toolCall('amend_plan', amend([{ op: 'shrink_effort', quest_key: 'floor-2', minutes: 99 }]))], finishReason: 'tool_calls' },
    ]);
    const out = await runMidDayAmend(
      { db, provider, fs: fsMemory, wakesUsedToday: 0, now },
      { reason: 'schedule change' },
    );
    expect(out.status).toBe('failed');
    expect(db.first<{ effort_min: number }>("SELECT effort_min FROM quests WHERE local_key = 'floor-2'")?.effort_min).toBe(45);
  });
});
