/**
 * Awakening orchestrator (T4.6, plan.md 10.1).
 *
 * Inputs: the assessment answers, the letter, chosen mode/persona, goals.
 * The model returns a structured payload (validated): profile, needs map,
 * three starting stats, a first codex set theme, and the first plan.
 *
 * Persistence order is deliberate: files first (cheap, idempotent), then one
 * SQLite transaction for stats + codex + plan. Any failure falls back to the
 * fallback generator so the user always reaches a first day.
 */
import { z } from 'zod';
import { needsMapSchema, validateNeedsMap, renderNeedsMap } from './needsMap';
import type { SqlDatabase } from '../data/db/driver';
import { withTransaction } from '../data/db/driver';
import { ProgressRepo } from '../data/repositories/progress';
import { StatsRepo, CodexRepo } from '../data/repositories/world';
import { PlansRepo } from '../data/repositories/plans';
import { AiRunsRepo } from '../data/repositories/system';
import { appDayOf, addLocalDays, assertLocalDate } from '../engine/clock';
import { readDayBoundary } from '../services/appSettings';
import { stablePrefix } from './prompts/frozen';
import { buildSnapshot } from './prompts/snapshot';
import { buildUserMessage } from './prompts/user';
import { runAgent, type AgentRunResult, type ChatClient, type ToolDefinition } from './agent/loop';
import {
  createMemoryToolContext,
  read_file,
  search_memory,
  type MemoryToolContext,
} from './memory/tools';
import type { MemoryFs } from './memory/fs';
import { parsePlan } from '../engine/plan/schema';
import { validatePlan } from '../engine/plan/validate';
import { validateCodexSetProposal } from '../engine/world/logic';
import { generateFallbackPlan } from '../engine/plan/fallback';
import { compilePlan } from '../engine/plan/compile';
import { appendDecision } from './memory/decisions';
import { acquireRunLock } from './runLock';
import { deterministicId } from '../engine/rng';
import { logger } from '../services/logger';
import type { ChatUsage } from './provider/types';
import type { LocalDate, Mode, Persona, Plan } from '../engine/types';

export interface AwakeningInput {
  /** Raw assessment answers (prompt -> answer), in order. */
  answers: Record<string, string>;
  /** The user's letter, verbatim. */
  letter: string | null;
  mode: Mode;
  persona: Persona;
  goals: string[];
}

export interface AwakeningDeps {
  db: SqlDatabase;
  provider: ChatClient;
  fs: MemoryFs;
  input: AwakeningInput;
  now?: Date;
  boundaryHour?: number;
  /** Exact plan dates (one or two). Defaults to tomorrow only. */
  forDates?: LocalDate[];
  seed?: string;
  maxRetries?: number;
}

export type AwakeningStatus = 'completed' | 'fallback' | 'already_running' | 'failed';

export interface AwakeningResult {
  status: AwakeningStatus;
  runId: string | null;
  planId?: string;
  statsCreated: string[];
  setCreated: string | null;
  tokens: ChatUsage;
  error?: string;
}

const zeroUsage = (): ChatUsage => ({ promptTokens: 0, completionTokens: 0, totalTokens: 0 });
const addUsage = (a: ChatUsage, b: ChatUsage): ChatUsage => ({
  promptTokens: a.promptTokens + b.promptTokens,
  completionTokens: a.completionTokens + b.completionTokens,
  totalTokens: a.totalTokens + b.totalTokens,
});

const statProposal = z.object({
  name: z.string().min(2).max(40),
  description: z.string().min(10).max(240),
  evidence: z.array(z.string().min(1).max(200)).min(1).max(4),
});

const codexItem = z.object({
  name: z.string().min(2).max(48),
  rarity: z.enum(['common', 'rare', 'epic', 'legendary']),
  flavor: z.string().min(4).max(200),
  source: z.enum(['gate', 'streak', 'boss', 'milestone', 'achievement']),
});

export const awakeningPayloadSchema = z.object({
  profile_markdown: z.string().min(80).max(2400),
  needs_map: needsMapSchema,
  stats: z.array(statProposal).length(3),
  set: z.object({
    name: z.string().min(3).max(48),
    theme: z.string().min(3).max(80),
    items: z.array(codexItem).min(6).max(12),
  }),
  plan: z.unknown(),
});
export type AwakeningPayload = z.infer<typeof awakeningPayloadSchema>;

const memoryToolSpecs = (): ToolDefinition[] => [
  {
    name: 'read_file',
    description: 'Read a memory file (or one section). Call this before writing.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string' },
        heading: { type: 'string' },
      },
      required: ['path'],
    },
    handler: async (args, ctx) =>
      read_file(
        ctx['memory'] as MemoryToolContext,
        args.path as string,
        args.heading as string | undefined,
      ),
  },
  {
    name: 'search_memory',
    description: 'Lexical search across memory.',
    parameters: {
      type: 'object',
      properties: { query: { type: 'string' }, limit: { type: 'number' } },
      required: ['query'],
    },
    handler: async (args, ctx) =>
      search_memory(
        ctx['memory'] as MemoryToolContext,
        args.query as string,
        (args.limit as number) ?? 5,
      ),
  },
];

function renderStatsFile(stats: Array<z.infer<typeof statProposal>>, date: string): string {
  const body = stats
    .map(
      (s) =>
        `## ${s.name}\n- why: ${s.description}\n- evidence:\n${s.evidence.map((e) => `  - ${e}`).join('\n')}\n- created: ${date}`,
    )
    .join('\n\n');
  return `<!-- description: Stats the System created, why, and the evidence each declares. -->\n# Stats\n\n${body}\n`;
}

export async function runAwakening(deps: AwakeningDeps): Promise<AwakeningResult> {
  const now = deps.now ?? new Date();
  const db = deps.db;
  const today = appDayOf(now, deps.boundaryHour ?? readDayBoundary(db));
  const forDates = deps.forDates ? [...deps.forDates] : [addLocalDays(today, 1)];
  if (forDates.length < 1 || forDates.length > 2) {
    throw new Error('Awakening forDates must contain exactly one or two local dates.');
  }
  if (new Set(forDates).size !== forDates.length) {
    throw new Error('Awakening forDates must not repeat a date.');
  }
  for (const date of forDates) assertLocalDate(date);
  const { input } = deps;
  const runs = new AiRunsRepo(db);

  const lock = acquireRunLock(db, 'awakening', now.getTime());
  if (!lock.acquired) {
    return {
      status: 'already_running',
      runId: null,
      statsCreated: [],
      setCreated: null,
      tokens: zeroUsage(),
    };
  }
  const runId = lock.runId!;

  let totalUsage = zeroUsage();
  let attempts = 0;

  const finish = (
    status: AwakeningStatus,
    planId: string | undefined,
    statsCreated: string[],
    setCreated: string | null,
    error?: string,
  ): AwakeningResult => {
    runs.finish(runId, {
      status: status === 'completed' ? 'success' : status === 'fallback' ? 'fallback' : 'failed',
      tokensIn: totalUsage.promptTokens,
      tokensOut: totalUsage.completionTokens,
      error,
      finishedAt: Date.now(),
    });
    return { status, runId, planId, statsCreated, setCreated, tokens: totalUsage, error };
  };

  try {
    const progress = new ProgressRepo(db).get();
    const snapshot = buildSnapshot({
      progress: { ...progress, mode: input.mode, persona: input.persona },
      wallet: { xp: 0, gold: 0, keys: 0, shards: 0 },
      day: null,
    });
    const answersText = Object.entries(input.answers)
      .map(([q, a]) => `Q: ${q}\nA: ${a}`)
      .join('\n\n');
    const task =
      `The user is waking to the System for the first time (${today}). ` +
      `Mode: ${input.mode}. Persona: ${input.persona}. Goals they named: ${input.goals.join('; ') || 'none given'}.\n` +
      `Plan dates: ${forDates.join(', ')}\n\n` +
      `Assessment answers:\n${answersText}\n\n` +
      (input.letter ? `Their letter:\n${input.letter}\n\n` : 'No letter was written.\n\n') +
      `Produce, in one submit_awakening call: a distilled profile (markdown, evidence-based, no fluff), ` +
      `a needs map (3-7 areas; weights sum to ~1; low confidence unless earned), exactly three starter stats ` +
      `with declared evidence, a first codex set (theme fitted to this person; 6-12 items; at least two deterministic ` +
      `sources (streak/boss/milestone/achievement); legendaries only from deterministic sources), and the first plan ` +
      `for exactly the Plan dates above. Set plan.forDates to those dates in the same order, plan.mode and plan.persona ` +
      `to the selected values, and plan.source to ai or mock. Keep it small and certain — this plan must succeed.`;

    const systemPrompt = stablePrefix(input.persona, input.mode);
    const userMessage = buildUserMessage({ task, map: '(first run — memory is empty)', snapshot });

    const memoryCtx = createMemoryToolContext(deps.fs, runId);
    const tools = memoryToolSpecs();
    const ctx = { memory: memoryCtx };

    const existingStats = new StatsRepo(db).list().map((s) => s.name.toLowerCase());

    let feedback: string | null = null;
    let payload: AwakeningPayload | null = null;
    let plan: Plan | null = null;
    let lastError = '';
    const maxAttempts = 1 + (deps.maxRetries ?? 2);

    for (attempts = 1; attempts <= maxAttempts; attempts++) {
      const message = feedback
        ? `${userMessage}\n\n# Your previous submission was rejected\n${feedback}\nFix these issues and submit again.`
        : userMessage;

      let result: AgentRunResult;
      try {
        result = await runAgent({
          provider: deps.provider,
          systemPrompt,
          userMessage: message,
          tools,
          terminalTool: 'submit_awakening',
          maxSteps: 12,
          ctx,
          validateTerminal: (args) => {
            const parsed = awakeningPayloadSchema.safeParse(args);
            if (!parsed.success) {
              return {
                ok: false,
                errors: parsed.error.issues
                  .slice(0, 10)
                  .map((i) => `${i.path.join('.')}: ${i.message}`),
              };
            }
            const p = parsed.data;
            const errors: string[] = [];
            errors.push(...validateNeedsMap(p.needs_map));
            const names = new Set(p.stats.map((s) => s.name.trim().toLowerCase()));
            if (names.size !== 3) errors.push('stats must have 3 distinct names');
            for (const s of p.stats) {
              if (existingStats.includes(s.name.trim().toLowerCase())) {
                errors.push(`stat "${s.name}" already exists`);
              }
            }
            const setCheck = validateCodexSetProposal({
              name: p.set.name,
              size: p.set.items.length,
              items: p.set.items.map((i) => ({ name: i.name, rarity: i.rarity, source: i.source })),
            });
            errors.push(...setCheck.issues);
            const planParsed = parsePlan(p.plan);
            if (!planParsed.success) {
              errors.push(
                ...planParsed.issues.slice(0, 10).map((i) => `plan.${i.path}: ${i.message}`),
              );
            } else {
              const submitted = planParsed.plan;
              if (submitted.forDates.join(',') !== forDates.join(',')) {
                errors.push(`plan.forDates must be exactly ${forDates.join(', ')}`);
              }
              if (submitted.mode !== input.mode) {
                errors.push(`plan.mode must be ${input.mode}`);
              }
              if (submitted.persona !== input.persona) {
                errors.push(`plan.persona must be ${input.persona}`);
              }
              if (submitted.source !== 'ai' && submitted.source !== 'mock') {
                errors.push('plan.source must be ai or mock');
              }
              const checked = validatePlan(submitted, { restedYesterday: true });
              errors.push(
                ...checked.issues.slice(0, 10).map((i) => `plan ${i.code} ${i.path}: ${i.message}`),
              );
            }
            return errors.length ? { ok: false, errors } : { ok: true };
          },
        });
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err);
        break;
      }
      totalUsage = addUsage(totalUsage, result.usage);

      if (result.status === 'submitted') {
        const parsed = awakeningPayloadSchema.safeParse(result.submission);
        const planParsed = parsed.success ? parsePlan(parsed.data.plan) : null;
        if (parsed.success && planParsed?.success) {
          payload = parsed.data;
          plan = planParsed.plan;
          break;
        }
        lastError = 'submitted payload failed validation after acceptance';
        break;
      }
      if (result.status === 'step_limit') {
        feedback =
          'You stopped at the step limit without calling submit_awakening. Decide sooner and submit.';
        lastError = 'step limit reached';
        continue;
      }
      lastError = `agent ended without submitting (${result.status})`;
      break;
    }

    if (!payload || !plan) {
      const fallback = generateFallbackPlan(null, {
        forDates,
        now: now.getTime(),
        seed: deps.seed,
        mode: input.mode,
        persona: input.persona,
      });
      const compiled = compilePlan(fallback, { now: now.getTime(), seed: deps.seed });
      new PlansRepo(db).insertCompiled(fallback, compiled);
      logger.warn('awakening', 'awakening failed; fallback plan stored', { lastError, runId });
      await appendDecision(
        deps.fs,
        `Awakening fell back to a generic first day (${lastError || 'validation failed'})`,
        runId,
      ).catch(() => undefined);
      return finish('fallback', fallback.planId, [], null, lastError);
    }

    // 1) Memory files (cheap, idempotent-ish).
    const profileBody = `${payload.profile_markdown.trim()}\n\n${renderNeedsMap(payload.needs_map)}\n`;
    await deps.fs.write(
      'user/profile.md',
      `<!-- description: Who the user is; distilled from the letter and assessment; includes the needs map. -->\n# Profile\n\n${profileBody}`,
    );
    const goalsList = input.goals.length
      ? input.goals.map((g) => `- ${g}`).join('\n')
      : '- (to be discovered)';
    await deps.fs.write(
      'user/goals.md',
      `<!-- description: The goals the user named at onboarding and since. -->\n# Goals\n\n${goalsList}\n`,
    );
    await deps.fs.write('world/stats.md', renderStatsFile(payload.stats, today));

    // 2) SQLite in one transaction: stats + codex set + plan.
    const setId = deterministicId('set', runId, payload.set.name);
    const statIds: string[] = [];
    withTransaction(db, () => {
      const stats = new StatsRepo(db);
      for (const s of payload!.stats) {
        const id = deterministicId('stat', runId, s.name);
        stats.create({
          id,
          name: s.name.trim(),
          description: s.description.trim(),
          evidence: s.evidence,
        });
        statIds.push(s.name.trim());
      }
      const codex = new CodexRepo(db);
      codex.createSet({
        id: setId,
        name: payload!.set.name,
        theme: payload!.set.theme,
        size: payload!.set.items.length,
        state: 'active',
      });
      payload!.set.items.forEach((item, i) => {
        codex.addItem({
          id: deterministicId('codex', runId, String(i), item.name),
          setId,
          name: item.name,
          rarity: item.rarity,
          flavor: item.flavor,
          sourceJson: JSON.stringify({ source: item.source }),
        });
      });
      const compiled = compilePlan(plan!, { now: now.getTime(), seed: deps.seed });
      new PlansRepo(db).insertCompiled(plan!, compiled);
    });

    await appendDecision(
      deps.fs,
      `Awakening complete: stats [${statIds.join(', ')}], set "${payload.set.name}", plan ${plan.planId}`,
      runId,
    ).catch(() => undefined);

    return finish('completed', plan.planId, statIds, setId);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logger.error('awakening', 'crashed', { error: message, runId });
    try {
      const fallback = generateFallbackPlan(null, {
        forDates,
        now: now.getTime(),
        seed: deps.seed,
        mode: input.mode,
        persona: input.persona,
      });
      const compiled = compilePlan(fallback, { now: now.getTime(), seed: deps.seed });
      new PlansRepo(db).insertCompiled(fallback, compiled);
      return finish('fallback', fallback.planId, [], null, message);
    } catch (fallbackErr) {
      logger.error('awakening', 'fallback failed too', { error: String(fallbackErr) });
      return finish('failed', undefined, [], null, message);
    }
  }
}
