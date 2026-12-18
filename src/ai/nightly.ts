/**
 * Nightly planning orchestrator (agent.md T4.5).
 *
 * Flow: lock → index/tag/retrieve → build prompt (frozen prefix + persona/mode
 * + snapshot/digest/MAP/snippets) → agent loop with memory tools + submit_plan
 * → semantic/lexical validation → persist + index quests (fallback plan on any
 * failure) → ai_runs + decision-log bookkeeping.
 */
import type { SqlDatabase } from '../data/db/driver';
import { SettingsRepo } from '../data/repositories/settings';
import { ProgressRepo } from '../data/repositories/progress';
import { LedgerRepo } from '../data/repositories/ledger';
import { DaysRepo } from '../data/repositories/days';
import { PlansRepo } from '../data/repositories/plans';
import { AiRunsRepo } from '../data/repositories/system';
import { addLocalDays, appDayOf, appDayStartMs } from '../engine/clock';
import { stablePrefix } from './prompts/frozen';
import { buildSnapshot } from './prompts/snapshot';
import { buildUserMessage } from './prompts/user';
import { runAgent, type AgentRunResult, type ChatClient, type ToolDefinition } from './agent/loop';
import {
  createMemoryToolContext,
  read_file,
  write_patch,
  search_memory,
  log_decision,
  type MemoryToolContext,
  type SearchHit as MemorySearchHit,
} from './memory/tools';
import type { MemoryFs } from './memory/fs';
import { parsePlan } from '../engine/plan/schema';
import { validatePlan } from '../engine/plan/validate';
import { compilePlan } from '../engine/plan/compile';
import { generateFallbackPlan } from '../engine/plan/fallback';
import { appendDecision } from './memory/decisions';
import { acquireRunLock } from './runLock';
import { logger } from '../services/logger';
import { readDayBoundary, scheduledPlanDates } from '../services/appSettings';
import type { ChatUsage } from './provider/types';
import type { LocalDate, Plan } from '../engine/types';
import { regenerateMap } from './memory/map';
import { collectDigestSignals } from '../services/digestSignals';
import { syncSystemEyes } from '../services/nativeWatch';
import type { Intelligence } from '../intelligence/types';
import {
  buildStoredDayDigest,
  indexCompiledQuests,
  indexDayDebrief,
  recentQuestSummaries,
  collectIndexSources,
} from '../intelligence/indexing';
import { validatePlanWithIntelligence } from '../intelligence/validator';

export interface NightlyDeps {
  db: SqlDatabase;
  provider: ChatClient;
  fs: MemoryFs;
  now?: Date;
  boundaryHour?: number;
  /** Compile seed; pass a fixed value in tests. */
  seed?: string;
  /** Override which dates get planned (default: tomorrow + plan length). Used by "plan my day" for same-day planning. */
  forDates?: LocalDate[];
  /** Overrides the digest text (tests, and the Phase 5 close-day path). */
  digestText?: string;
  /** Optional native adapter; tests and host simulations retain lexical behavior. */
  intelligence?: Intelligence;
  /** Extra validation-retry rounds after the first attempt. Default 2. */
  maxRetries?: number;
}

export type NightlyStatus = 'submitted' | 'fallback' | 'already_running' | 'failed';

export interface NightlyResult {
  status: NightlyStatus;
  runId: string | null;
  planId?: string;
  attempts: number;
  tokens: ChatUsage;
  error?: string;
  revealMode: 'morning' | 'immediate';
}

const zeroUsage = (): ChatUsage => ({ promptTokens: 0, completionTokens: 0, totalTokens: 0 });
const addUsage = (a: ChatUsage, b: ChatUsage): ChatUsage => ({
  promptTokens: a.promptTokens + b.promptTokens,
  completionTokens: a.completionTokens + b.completionTokens,
  totalTokens: a.totalTokens + b.totalTokens,
});

const memoryToolSpecs = (): ToolDefinition[] => [
  {
    name: 'read_file',
    description: 'Read a memory file (or one section of it). Call this before writing.',
    parameters: {
      type: 'object',
      properties: {
        path: {
          type: 'string',
          description: 'Path relative to the memory root, e.g. user/patterns.md',
        },
        heading: {
          type: 'string',
          description: 'Optional section heading to read only that section',
        },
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
    name: 'write_patch',
    description:
      'Patch a memory file. Ops: create_file{content}, compact{content}, replace_section{heading, body}, append_section{heading, body}. Content must start with a description header.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string' },
        op: {
          type: 'object',
          properties: {
            kind: {
              type: 'string',
              enum: ['create_file', 'compact', 'replace_section', 'append_section'],
            },
            content: { type: 'string' },
            heading: { type: 'string' },
            body: { type: 'string' },
          },
          required: ['kind'],
        },
      },
      required: ['path', 'op'],
    },
    handler: async (args, ctx) =>
      write_patch(ctx['memory'] as MemoryToolContext, args.path as string, args.op as never),
  },
  {
    name: 'search_memory',
    description: 'Lexical search across memory. Returns the best-matching files with excerpts.',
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
  {
    name: 'log_decision',
    description: 'Record one line in the decision log: what you decided and why.',
    parameters: {
      type: 'object',
      properties: { text: { type: 'string' } },
      required: ['text'],
    },
    handler: async (args, ctx) =>
      log_decision(ctx['memory'] as MemoryToolContext, args.text as string),
  },
];

function readRevealMode(db: SqlDatabase): 'morning' | 'immediate' {
  const row = new SettingsRepo(db).get<string>('reveal_mode');
  return row === 'immediate' ? 'immediate' : 'morning';
}

/** Rough rest check for the safety floor: did the day before `date` involve rest? */
function restedYesterday(db: SqlDatabase, today: string): boolean {
  const yesterday = addLocalDays(today, -1);
  const row = new DaysRepo(db).getByDate(yesterday);
  if (!row) return true; // unknown — don't block intensity 5 on missing data alone
  const debrief = row.debrief_json ? (JSON.parse(row.debrief_json) as { dayType?: string }) : {};
  if (debrief.dayType === 'rest' || debrief.dayType === 'recovery') return true;
  const plan = row.plan_id ? new PlansRepo(db).get(row.plan_id) : undefined;
  if (!plan) return false;
  try {
    const parsed = parsePlan(JSON.parse(plan.planJson));
    return parsed.success && (parsed.plan.dayType === 'rest' || parsed.plan.dayType === 'recovery');
  } catch {
    return false;
  }
}

const cleanInline = (value: unknown, max: number): string =>
  String(value ?? '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);

function latestClosedDate(db: SqlDatabase, today: string): string | null {
  return (
    db.first<{ local_date: string }>(
      `SELECT local_date FROM days
       WHERE local_date <= ? AND state IN ('closed', 'auto_closed')
       ORDER BY local_date DESC LIMIT 1`,
      [today],
    )?.local_date ?? null
  );
}

function defaultDigest(db: SqlDatabase, today: string): string {
  const days = new DaysRepo(db);
  let missed = 0;
  for (let i = 1; i <= 14; i++) {
    const row = days.getByDate(addLocalDays(today, -i));
    if (row?.state === 'missed') missed += 1;
    else if (row && (row.state === 'closed' || row.state === 'auto_closed')) break;
    else if (!row) break; // no data — stop counting
  }
  const lines = [`days_missed: ${missed}`];
  const dayStart = appDayStartMs(today, readDayBoundary(db));
  const questionEvents = db.all<{ type: string; payload_json: string | null }>(
    `SELECT type, payload_json FROM event_log
     WHERE type IN ('question_answered', 'question_skipped') AND at >= ?
     ORDER BY id DESC LIMIT 10`,
    [dayStart],
  );
  if (questionEvents.length > 0) {
    lines.push('question_answers:');
    for (const event of questionEvents.reverse()) {
      try {
        const payload = event.payload_json
          ? (JSON.parse(event.payload_json) as Record<string, unknown>)
          : {};
        const verb = event.type === 'question_answered' ? 'answered' : 'skipped';
        const answer =
          payload.answer === undefined
            ? ''
            : ` -> ${cleanInline(JSON.stringify(payload.answer), 120)}`;
        lines.push(
          `- ${verb}: ${cleanInline(payload.prompt, 140)}${answer} (${cleanInline(payload.targetFile, 80)})`,
        );
      } catch {
        lines.push('- unreadable question event');
      }
    }
  }
  const closedDate = latestClosedDate(db, today);
  const latestDigest = closedDate ? buildStoredDayDigest(db, closedDate) : null;
  if (latestDigest) lines.push(latestDigest);
  return lines.join('\n');
}

function readLatestPlan(db: SqlDatabase): Plan | null {
  const latest = new PlansRepo(db).latest();
  if (!latest) return null;
  try {
    const parsed = parsePlan(JSON.parse(latest.planJson));
    return parsed.success ? parsed.plan : null;
  } catch {
    return null;
  }
}

async function persistValidated(
  db: SqlDatabase,
  plan: Plan,
  seed: string | undefined,
  now: Date,
  intelligence?: Intelligence,
): Promise<string> {
  const compiled = compilePlan(plan, {
    now: now.getTime(),
    seed: seed ?? `nightly-${now.getTime()}`,
  });
  new PlansRepo(db).insertCompiled(plan, compiled);
  if (intelligence) {
    try {
      await indexCompiledQuests(intelligence, plan, compiled);
    } catch (error) {
      // The compiled plan is source of truth; an index can always be rebuilt.
      logger.warn('intelligence', 'quest indexing failed', { error: String(error) });
    }
  }
  try {
    await syncSystemEyes(db, now);
  } catch (error) {
    // Planning must not fail because a native permission/module is unavailable.
    logger.warn('native-watch', 'post-plan watcher sync failed', { error: String(error) });
  }
  return plan.planId;
}

export async function runNightlyPlan(deps: NightlyDeps): Promise<NightlyResult> {
  const now = deps.now ?? new Date();
  const db = deps.db;
  const today = appDayOf(now, deps.boundaryHour ?? readDayBoundary(db));
  const tomorrow = addLocalDays(today, 1);

  const revealMode = readRevealMode(db);
  const runs = new AiRunsRepo(db);
  const lock = acquireRunLock(db, 'nightly', now.getTime());
  if (!lock.acquired) {
    return { status: 'already_running', runId: null, attempts: 0, tokens: zeroUsage(), revealMode };
  }
  const runId = lock.runId!;

  const forDates = deps.forDates ?? scheduledPlanDates(db, tomorrow);

  const finish = (
    status: NightlyResult['status'],
    planId: string | undefined,
    attempts: number,
    tokens: ChatUsage,
    error?: string,
  ): NightlyResult => {
    runs.finish(runId, {
      status: status === 'submitted' ? 'success' : status === 'fallback' ? 'fallback' : 'failed',
      tokensIn: tokens.promptTokens,
      tokensOut: tokens.completionTokens,
      error,
      finishedAt: Date.now(),
    });
    return { status, runId, planId, attempts, tokens, error, revealMode };
  };

  let totalUsage = zeroUsage();
  let attempts = 0;

  try {
    const progress = new ProgressRepo(db).get();
    const snapshot = buildSnapshot({
      progress,
      wallet: new LedgerRepo(db).balances(),
      day: new DaysRepo(db).getByDate(today) ?? null,
    });
    let map = '# MAP\n(unavailable)';
    try {
      map = await deps.fs.read('MAP.md');
    } catch {
      logger.warn('nightly', 'MAP.md unreadable; continuing without it');
    }
    if (deps.intelligence) {
      try {
        const closedDate = latestClosedDate(db, today);
        if (closedDate) await indexDayDebrief(db, deps.intelligence, closedDate);
        // Memory writes from the previous run are refreshed before retrieval;
        // unchanged quest history is not needlessly re-embedded every night.
        const sources = await collectIndexSources(db, deps.fs);
        for (const source of sources.filter((entry) => entry.sourceType === 'note')) {
          await deps.intelligence.indexText(
            source.sourceType,
            source.sourceId,
            source.text,
            source.createdAt,
          );
        }
      } catch (error) {
        logger.warn('intelligence', 'pre-nightly indexing failed; using available index', {
          error: String(error),
        });
      }
    }
    const baseDigest = deps.digestText ?? defaultDigest(db, today);
    let digest = baseDigest;
    try {
      const signals = await collectDigestSignals(db, now);
      if (signals) digest = `${baseDigest}\n${signals}`;
    } catch (error) {
      logger.warn('nightly', 'optional signals could not be collected', { error: String(error) });
    }
    const systemPrompt = stablePrefix(progress.persona, progress.mode);
    const task =
      `Plan the ${forDates.length === 1 ? 'day' : `next ${forDates.length} days`} starting ${forDates[0]}. ` +
      `Read the memory files you need, then call submit_plan with the complete plan. ` +
      `Days to plan: ${forDates.join(', ')}.` +
      (forDates.length > 1
        ? ' Set day on every dungeon, standalone quest, sealed event and question; every date needs independent content within the daily budgets.'
        : '');
    let snippets: { path: string; excerpt: string }[] = [];
    if (deps.intelligence) {
      try {
        const hits = await deps.intelligence.search(`${task}\n${digest}`, 5, {
          sourceTypes: ['note', 'debrief', 'digest'],
        });
        snippets = hits.map((hit) => ({
          path: hit.sourceType === 'note' ? hit.sourceId : `${hit.sourceType}/${hit.sourceId}`,
          excerpt: hit.text.trim().slice(0, 700),
        }));
      } catch (error) {
        logger.warn('intelligence', 'nightly retrieval failed; continuing without snippets', {
          error: String(error),
        });
      }
    }
    const baseMessage = buildUserMessage({ task, map, snapshot, digest, snippets });

    const memoryCtx = createMemoryToolContext(deps.fs, runId);
    if (deps.intelligence) {
      const intelligence = deps.intelligence;
      memoryCtx.semanticSearch = async (query, limit): Promise<MemorySearchHit[]> => {
        const hits = await intelligence.search(query, limit, {
          sourceTypes: ['note', 'debrief', 'digest'],
        });
        return hits.map((hit) => ({
          path: hit.sourceType === 'note' ? hit.sourceId : `${hit.sourceType}/${hit.sourceId}`,
          score: hit.score,
          excerpt: hit.text.trim().slice(0, 700),
        }));
      };
    }
    const tools = memoryToolSpecs();
    const ctx = { memory: memoryCtx };

    let feedback: string | null = null;
    let plan: Plan | null = null;
    let lastError = '';
    const maxAttempts = 1 + (deps.maxRetries ?? 2);
    const recentQuests = recentQuestSummaries(db, forDates[0] ?? tomorrow);

    for (attempts = 1; attempts <= maxAttempts; attempts++) {
      const userMessage = feedback
        ? `${baseMessage}\n\n# Your previous submission was rejected\n${feedback}\nFix these issues and submit again.`
        : baseMessage;

      let result: AgentRunResult;
      try {
        result = await runAgent({
          provider: deps.provider,
          systemPrompt,
          userMessage,
          tools,
          terminalTool: 'submit_plan',
          maxSteps: 12,
          ctx,
          validateTerminal: async (args) => {
            const parsed = parsePlan(args);
            if (!parsed.success) {
              return { ok: false, errors: parsed.issues.map((i) => `${i.path}: ${i.message}`) };
            }
            const validationContext = {
              restedYesterday: restedYesterday(db, today),
              recentQuestSummaries: recentQuests,
            };
            const checked = deps.intelligence
              ? await validatePlanWithIntelligence(
                  args,
                  validationContext,
                  deps.intelligence,
                  now.getTime(),
                )
              : validatePlan(args, validationContext);
            if (!checked.ok) {
              return {
                ok: false,
                errors: checked.issues.map((i) => `${i.code} ${i.path}: ${i.message}`),
              };
            }
            return { ok: true };
          },
        });
      } catch (err) {
        // Provider-level failure: no point retrying the agent loop.
        lastError = err instanceof Error ? err.message : String(err);
        if (process.env.AI_DEBUG && err instanceof Error) console.error('AGENT CRASH', err.stack);
        break;
      }
      totalUsage = addUsage(totalUsage, result.usage);

      if (result.status === 'submitted') {
        const parsed = parsePlan(result.submission);
        if (parsed.success) {
          plan = parsed.plan;
          break;
        }
        lastError = 'submitted plan failed to parse after acceptance';
        break;
      }
      if (result.status === 'step_limit') {
        feedback =
          'You stopped at the step limit without calling submit_plan. Fewer reads, then submit.';
        lastError = 'step limit reached';
        continue; // allow a final retry with the hint
      }
      lastError = `agent ended without submitting (${result.status})`;
      break;
    }

    if (plan) {
      const planId = await persistValidated(db, plan, deps.seed, now, deps.intelligence);
      await afterglow(
        deps,
        runId,
        `Nightly plan ${planId} submitted (${attempts} attempt${attempts === 1 ? '' : 's'})`,
      );
      return finish('submitted', planId, attempts, totalUsage);
    }

    const fallback = generateFallbackPlan(readLatestPlan(db), {
      forDates,
      now: now.getTime(),
      seed: deps.seed,
    });
    const planId = await persistValidated(db, fallback, deps.seed, now, deps.intelligence);
    logger.warn('nightly', 'planning failed; used fallback plan', { lastError, runId });
    await afterglow(
      deps,
      runId,
      `Nightly fallback plan ${planId} (${lastError || 'validation failed'})`,
    );
    return finish('fallback', planId, attempts, totalUsage, lastError);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logger.error('nightly', 'nightly run crashed', {
      error: message,
      runId,
      stack: err instanceof Error ? err.stack : undefined,
    });
    if (process.env.AI_DEBUG) console.error('NIGHTLY DEBUG', err);
    let planId: string | undefined;
    try {
      const fallback = generateFallbackPlan(readLatestPlan(db), {
        forDates,
        now: now.getTime(),
        seed: deps.seed,
      });
      planId = await persistValidated(db, fallback, deps.seed, now, deps.intelligence);
    } catch (fallbackErr) {
      logger.error('nightly', 'fallback failed too', { error: String(fallbackErr) });
    }
    return finish(planId ? 'fallback' : 'failed', planId, attempts, totalUsage, message);
  }
}

async function afterglow(deps: NightlyDeps, runId: string, decision: string): Promise<void> {
  try {
    await regenerateMap(deps.fs);
  } catch (err) {
    logger.warn('nightly', 'map regeneration failed', { error: String(err) });
  }
  try {
    await appendDecision(deps.fs, decision, runId);
  } catch (err) {
    logger.warn('nightly', 'decision log append failed', { error: String(err) });
  }
}
