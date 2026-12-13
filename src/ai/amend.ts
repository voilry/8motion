/**
 * Mid-day amend orchestrator (T4.8, plan.md 6.4).
 *
 * The cheap model may request a tiny set of ops on the remaining plan when
 * the day has derailed (illness, meetings moved, energy crater). Code owns
 * the bounds (src/engine/amend.ts); the model only proposes. At most
 * MAX_AMEND_WAKES per day, enforced here via wakesUsedToday.
 */
import { z } from 'zod';
import type { SqlDatabase } from '../data/db/driver';
import { withTransaction } from '../data/db/driver';
import { PlansRepo } from '../data/repositories/plans';
import { AiRunsRepo } from '../data/repositories/system';
import { parsePlan } from '../engine/plan/schema';
import { validateAmendOps, type AmendableQuest, type AmendOp } from '../engine/amend';
import { BUDGETS } from '../engine/constants';
import { appDayOf } from '../engine/clock';
import { stablePrefix } from './prompts/frozen';
import {
  runAgent,
  type AgentRunResult,
  type ChatClient,
} from './agent/loop';
import { appendDecision } from './memory/decisions';
import { acquireRunLock } from './runLock';
import { logger } from '../services/logger';
import type { MemoryFs } from './memory/fs';
import type { Plan } from '../engine/types';
import { ProgressRepo } from '../data/repositories/progress';

export const MAX_AMEND_WAKES = BUDGETS.midDayWakesPerDay;

const amendOpSchema = z.discriminatedUnion('op', [
  z.object({ op: z.literal('shrink_effort'), quest_key: z.string().min(1), minutes: z.number().int().min(5) }),
  z.object({ op: z.literal('drop_quest'), quest_key: z.string().min(1), reason: z.string().min(3).max(200) }),
  z.object({
    op: z.literal('swap_quest'),
    quest_key: z.string().min(1),
    replacement: z.object({
      title: z.string().min(1).max(80),
      objective: z.string().min(1).max(200),
      effort_min: z.number().int().min(5).max(180),
      intensity: z.number().int().min(1).max(5),
      category: z.string().min(1).max(40),
    }),
  }),
  z.object({ op: z.literal('rescope_day') }),
]);

export const amendPayloadSchema = z.object({
  ops: z.array(amendOpSchema).min(1).max(3),
  rationale: z.string().min(3).max(300),
});
export type AmendPayload = z.infer<typeof amendPayloadSchema>;

export interface AmendDeps {
  db: SqlDatabase;
  provider: ChatClient;
  fs: MemoryFs;
  /** How many mid-day wakes were already used today (caller tracks via settings/events). */
  wakesUsedToday: number;
  now?: Date;
  boundaryHour?: number;
}

export type AmendStatus = 'amended' | 'rejected' | 'failed' | 'budget_exhausted' | 'no_plan' | 'already_running';

export interface AmendResult {
  status: AmendStatus;
  appliedOps: number;
  changes: string[];
  error?: string;
}

export async function runMidDayAmend(
  deps: AmendDeps,
  request: { reason: string; note?: string },
): Promise<AmendResult> {
  const now = deps.now ?? new Date();
  const today = appDayOf(now, deps.boundaryHour ?? 4);
  const db = deps.db;

  if (deps.wakesUsedToday >= MAX_AMEND_WAKES) {
    return { status: 'budget_exhausted', appliedOps: 0, changes: [] };
  }

  const plans = new PlansRepo(db);
  const active = plans.activeForDate(today);
  if (!active) return { status: 'no_plan', appliedOps: 0, changes: [] };
  const plan = parsePlan(JSON.parse(active.planJson));
  if (!plan.success) {
    logger.error('amend', 'active plan failed to parse', { planId: active.id });
    return { status: 'failed', appliedOps: 0, changes: [], error: 'active plan failed to parse' };
  }

  const progress = new ProgressRepo(db).get();
  const lock = acquireRunLock(db, 'midday', now.getTime());
  if (!lock.acquired) return { status: 'already_running', appliedOps: 0, changes: [] };
  const runId = lock.runId!;
  const runs = new AiRunsRepo(db);

  try {
    // Quests eligible for amendment: open, in the plan, not sealed.
    const rows = db.all<{
      local_key: string;
      is_boss: number;
      state: string;
      sealed: number;
      effort_min: number;
      intensity: number;
      title: string;
    }>(
      `SELECT local_key, is_boss, state, sealed, effort_min, intensity, title
       FROM quests WHERE plan_id = ?`,
      [active.id],
    );
    const amendable: AmendableQuest[] = rows
      .filter((r) => r.sealed === 0)
      .map((r) => ({
        key: r.local_key,
        isBoss: r.is_boss === 1,
        sealed: r.sealed === 1,
        state: r.state,
        effortMin: r.effort_min,
        intensity: r.intensity,
      }));
    const open = amendable.filter((q) => ['offered', 'accepted', 'in_progress'].includes(q.state));
    if (open.length === 0) {
      runs.finish(runId, { status: 'success', error: 'nothing left to amend', finishedAt: Date.now() });
      return { status: 'rejected', appliedOps: 0, changes: [], error: 'no open quests remain' };
    }

    const questLines = open
      .map(
        (q) =>
          `- ${q.key}${q.isBoss ? ' (BOSS)' : ''} [${q.state}] ${q.effortMin}m intensity ${q.intensity}`,
      )
      .join('\n');

    const task =
      `It is mid-day on ${today}. The user reports: ${request.reason}${request.note ? ` — "${request.note}"` : ''}.\n\n` +
      `The remaining open quests are:\n${questLines}\n\n` +
      `Call amend_plan with at most 3 ops that make the rest of the day survivable. ` +
      `shrink_effort lowers a quest's minutes; drop_quest removes one (never the boss); ` +
      `swap_quest replaces one with an equal-or-easier sibling (same goal family); ` +
      `rescope_day wipes everything remaining for a recovery day. ` +
      `Never exceed the bounds; the system rejects violations.`;

    // The mid-day call uses the main configured model today; when a cheaper
    // model is configured it should be selected by the caller's provider
    // (kept out of here to keep one code path).
    let result: AgentRunResult;
    try {
      result = await runAgent({
        provider: deps.provider,
        systemPrompt: stablePrefix(progress.persona, progress.mode),
        userMessage: task,
        tools: [],
        terminalTool: 'amend_plan',
        maxSteps: 6,
        maxTokens: 1200,
        temperature: 0.4,
        validateTerminal: (args) => {
          const parsed = amendPayloadSchema.safeParse(args);
          if (!parsed.success) {
            return { ok: false, errors: parsed.error.issues.slice(0, 8).map((i) => `${i.path.join('.')}: ${i.message}`) };
          }
          const check = validateAmendOps(parsed.data.ops as AmendOp[], amendable);
          return check.ok ? { ok: true } : { ok: false, errors: check.errors };
        },
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      runs.finish(runId, { status: 'failed', error: message, finishedAt: Date.now() });
      return { status: 'failed', appliedOps: 0, changes: [], error: message };
    }

    if (result.status !== 'submitted') {
      const message = result.status === 'step_limit' ? 'model did not produce an amendment' : 'model stopped without amend_plan';
      runs.finish(runId, { status: 'failed', error: message, finishedAt: Date.now() });
      return { status: 'failed', appliedOps: 0, changes: [], error: message };
    }

    const payload = amendPayloadSchema.parse(result.submission);
    const changes: string[] = [];

    withTransaction(db, () => {
      const planRow = new PlansRepo(db).get(active.id)!;
      const parsedPlan = parsePlan(JSON.parse(planRow.planJson));
      if (!parsedPlan.success) throw new Error('plan unreadable during amend');
      const nextPlan = applyOpsToPlan(parsedPlan.plan, payload.ops);
      db.run('UPDATE plans SET plan_json = ?, status = ? WHERE id = ?', [
        JSON.stringify(nextPlan),
        'amended',
        active.id,
      ]);
      for (const op of payload.ops) {
        switch (op.op) {
          case 'shrink_effort':
            db.run('UPDATE quests SET effort_min = ? WHERE plan_id = ? AND local_key = ?', [op.minutes, active.id, op.quest_key]);
            changes.push(`${op.quest_key} shrunk to ${op.minutes}m`);
            break;
          case 'drop_quest':
            db.run(`UPDATE quests SET state = 'expired', ended_at = ? WHERE plan_id = ? AND local_key = ?`, [Date.now(), active.id, op.quest_key]);
            changes.push(`${op.quest_key} dropped (${op.reason})`);
            break;
          case 'swap_quest':
            db.run(
              `UPDATE quests SET title = ?, objective = ?, effort_min = ?, intensity = ?, category = ? WHERE plan_id = ? AND local_key = ?`,
              [op.replacement.title, op.replacement.objective, op.replacement.effort_min, op.replacement.intensity, op.replacement.category, active.id, op.quest_key],
            );
            changes.push(`${op.quest_key} swapped for "${op.replacement.title}"`);
            break;
          case 'rescope_day':
            db.run(
              `UPDATE quests SET state = 'expired', ended_at = ?
               WHERE plan_id = ? AND state IN ('offered', 'accepted', 'in_progress')`,
              [Date.now(), active.id],
            );
            changes.push('day rescoped to recovery');
            break;
        }
      }
    });

    await appendDecision(
      deps.fs,
      `Mid-day amend (${request.reason}): ${changes.join('; ')}. Why: ${payload.rationale}`,
      runId,
    ).catch(() => undefined);

    runs.finish(runId, {
      status: 'success',
      tokensIn: result.usage.promptTokens,
      tokensOut: result.usage.completionTokens,
      finishedAt: Date.now(),
    });
    return { status: 'amended', appliedOps: payload.ops.length, changes };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logger.error('amend', 'crashed', { error: message, runId });
    runs.finish(runId, { status: 'failed', error: message, finishedAt: Date.now() });
    return { status: 'failed', appliedOps: 0, changes: [], error: message };
  }
}

/**
 * Mirror shrink/swap edits into plan_json so the stored plan stays truthful.
 * Drops and rescopes live only in the quests table (state machine truth);
 * plan_json keeps the authored plan for the record.
 */
function applyOpsToPlan(plan: Plan, ops: AmendOp[]): Plan {
  const applyTo = <Q extends { key: string; effortMin: number; intensity: number; title: string; objective: string; category: string }>(q: Q): Q => {
    for (const op of ops) {
      if ('quest_key' in op && op.quest_key !== q.key) continue;
      if (op.op === 'shrink_effort') return { ...q, effortMin: op.minutes };
      if (op.op === 'swap_quest') {
        return {
          ...q,
          title: op.replacement.title,
          objective: op.replacement.objective,
          effortMin: op.replacement.effort_min,
          intensity: op.replacement.intensity,
          category: op.replacement.category,
        };
      }
    }
    return q;
  };

  return {
    ...plan,
    dungeons: plan.dungeons.map((d) => ({
      ...d,
      floors: d.floors.map((f) => applyTo(f)),
      bossFloor: applyTo(d.bossFloor),
    })),
    quests: plan.quests.map((q) => applyTo(q)),
  };
}
