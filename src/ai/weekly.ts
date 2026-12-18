/**
 * Weekly review orchestrator (T4.7, plan.md 10.6).
 *
 * Rewrites patterns.md (compaction), retunes the needs map, and lets the
 * model propose at most one new stat and a couple of titles — everything
 * validated by code before it lands. On provider failure nothing is written
 * except a failed ai_runs row.
 */
import { z } from 'zod';
import type { SqlDatabase } from '../data/db/driver';
import { withTransaction } from '../data/db/driver';
import { ProgressRepo } from '../data/repositories/progress';
import { LedgerRepo } from '../data/repositories/ledger';
import { StatsRepo, TitlesRepo } from '../data/repositories/world';
import { DaysRepo } from '../data/repositories/days';
import { AiRunsRepo, PredictionsRepo } from '../data/repositories/system';
import { addLocalDays, appDayOf } from '../engine/clock';
import { stablePrefix } from './prompts/frozen';
import { buildSnapshot } from './prompts/snapshot';
import { buildUserMessage } from './prompts/user';
import { runAgent, type AgentRunResult, type ChatClient, type ToolDefinition } from './agent/loop';
import {
  createMemoryToolContext,
  read_file,
  search_memory,
  type MemoryToolContext,
  type SearchHit as MemorySearchHit,
} from './memory/tools';
import { writeFile, replaceSection, appendToSection } from './memory/sections';
import { budgetFor, estimateTokens } from './memory/budgets';
import { regenerateMap } from './memory/map';
import { appendDecision } from './memory/decisions';
import { acquireRunLock } from './runLock';
import { verifyTitleEvidence } from '../engine/world/logic';
import { logger } from '../services/logger';
import { needsMapSchema, validateNeedsMap, renderNeedsMap } from './needsMap';
import type { MemoryFs } from './memory/fs';
import type { ChatUsage } from './provider/types';
import type { Intelligence } from '../intelligence/types';
import {
  proposeCompactions,
  validateCompactionProposal,
  type Observation,
} from '../intelligence/compaction';

export interface WeeklyDeps {
  db: SqlDatabase;
  provider: ChatClient;
  fs: MemoryFs;
  now?: Date;
  boundaryHour?: number;
  maxRetries?: number;
  intelligence?: Intelligence;
}

export type WeeklyStatus = 'completed' | 'failed' | 'already_running';

export interface WeeklyResult {
  status: WeeklyStatus;
  runId: string | null;
  statsCreated: string[];
  titlesGranted: string[];
  needsMapUpdated: boolean;
  patternsRewritten: boolean;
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

const titleProposal = z.object({
  name: z.string().min(3).max(48),
  description: z.string().min(4).max(200),
  evidence: z.string().min(10).max(400),
});

export const weeklyReviewPayloadSchema = z.object({
  patterns_markdown: z.string().min(40),
  needs_map: needsMapSchema.optional(),
  stat_proposals: z.array(statProposal).max(1).optional(),
  title_proposals: z.array(titleProposal).max(2).optional(),
  notes: z.string().max(600).optional(),
});
export type WeeklyReviewPayload = z.infer<typeof weeklyReviewPayloadSchema>;

const memoryToolSpecs = (): ToolDefinition[] => [
  {
    name: 'read_file',
    description: 'Read a memory file (or one section). Call this before writing.',
    parameters: {
      type: 'object',
      properties: { path: { type: 'string' }, heading: { type: 'string' } },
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

export async function runWeeklyReview(deps: WeeklyDeps): Promise<WeeklyResult> {
  const now = deps.now ?? new Date();
  const today = appDayOf(now, deps.boundaryHour ?? 4);
  const db = deps.db;
  const runs = new AiRunsRepo(db);

  const lock = acquireRunLock(db, 'weekly', now.getTime());
  if (!lock.acquired) {
    return {
      status: 'already_running',
      runId: null,
      statsCreated: [],
      titlesGranted: [],
      needsMapUpdated: false,
      patternsRewritten: false,
      tokens: zeroUsage(),
    };
  }
  const runId = lock.runId!;

  let totalUsage = zeroUsage();
  let attempts = 0;

  const finish = (
    status: WeeklyStatus,
    extra: Omit<Omit<WeeklyResult, 'status' | 'runId' | 'tokens'>, 'error'> & { error?: string },
  ): WeeklyResult => {
    runs.finish(runId, {
      status: status === 'completed' ? 'success' : 'failed',
      tokensIn: totalUsage.promptTokens,
      tokensOut: totalUsage.completionTokens,
      error: extra.error,
      finishedAt: Date.now(),
    });
    return { status, runId, tokens: totalUsage, ...extra };
  };

  try {
    const progress = new ProgressRepo(db).get();
    const snapshot = buildSnapshot({
      progress,
      wallet: new LedgerRepo(db).balances(),
      day: null,
    });
    const digest = buildWeekDigest(db, today);
    const corpus = buildCorpus(db);
    const existingStats = new StatsRepo(db).list();
    const statsCreatedLast7d = new StatsRepo(db).countCreatedSince(
      now.getTime() - 7 * 24 * 3600 * 1000,
    );
    const calibration = calibrationSummary(db);
    const observations = compactionObservations(db);
    let compactionContext = '(no near-duplicate groups)';
    if (deps.intelligence) {
      try {
        const proposals = await proposeCompactions(observations, deps.intelligence);
        const valid = proposals.filter(
          (proposal) => validateCompactionProposal(proposal, observations).length === 0,
        );
        if (valid.length > 0) {
          compactionContext = valid
            .map(
              (proposal) =>
                `## ${proposal.id} (cosine ≥ ${proposal.score.toFixed(2)})\n${proposal.mergedText}`,
            )
            .join('\n\n');
        }
      } catch (error) {
        logger.warn('intelligence', 'weekly compaction proposal failed', { error: String(error) });
      }
    }

    const systemPrompt = stablePrefix(progress.persona, progress.mode);
    const task =
      `Weekly review (${today}). You are rewriting the user's long-term memory:\n` +
      `1. Rewrite user/patterns.md completely: merge near-duplicates, drop stale observations, keep what still holds. ` +
      `It MUST stay under ${budgetFor('user/patterns.md')} estimated tokens — compact hard.\n` +
      `2. Optionally adjust the needs map (areas may be renamed/split to fit the person; weights must sum to ~1).\n` +
      `3. Propose at most ${statsCreatedLast7d >= 1 ? 'ZERO' : 'ONE'} new stat (one per week, code-verified against evidence).\n` +
      `4. Propose up to 2 titles; each must cite evidence that literally appears in the quest corpus.\n` +
      `Call submit_review with the result.\n\n` +
      `# This week in data\n${digest}\n\n` +
      `# Calibration\n${calibration}\n\n` +
      `# Existing stats (do not duplicate)\n${existingStats.map((s) => `- ${s.name}: ${s.description}`).join('\n') || '(none yet)'}\n\n` +
      `# Validated near-duplicate observations\nMerge these groups where useful; do not add facts beyond the source evidence.\n${compactionContext}`;

    const userMessage = buildUserMessage({ task, map: await safeMap(deps.fs), snapshot });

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
    const ctx = { memory: memoryCtx };
    const tools = memoryToolSpecs();

    let feedback: string | null = null;
    let payload: WeeklyReviewPayload | null = null;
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
          terminalTool: 'submit_review',
          maxSteps: 12,
          ctx,
          validateTerminal: (args) => {
            const parsed = weeklyReviewPayloadSchema.safeParse(args);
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
            const tokens = estimateTokens(p.patterns_markdown);
            const budget = budgetFor('user/patterns.md')!;
            if (tokens > budget) {
              errors.push(
                `patterns_markdown is ~${tokens} tokens; budget is ${budget}. Compact it.`,
              );
            }
            if (p.needs_map) errors.push(...validateNeedsMap(p.needs_map));
            if (p.stat_proposals && p.stat_proposals.length > 0 && statsCreatedLast7d >= 1) {
              errors.push('A stat was already created in the last 7 days; omit stat_proposals.');
            }
            for (const s of p.stat_proposals ?? []) {
              if (
                existingStats.some(
                  (e) => e.name.trim().toLowerCase() === s.name.trim().toLowerCase(),
                )
              ) {
                errors.push(`stat "${s.name}" already exists`);
              }
            }
            for (const t of p.title_proposals ?? []) {
              const check = verifyTitleEvidence(t.evidence, corpus);
              if (!check.ok) {
                errors.push(
                  `title "${t.name}" evidence not grounded in history (coverage ${check.coverage.toFixed(2)}; missing: ${check.missing.join(', ')})`,
                );
              }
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
        const parsed = weeklyReviewPayloadSchema.safeParse(result.submission);
        if (parsed.success) {
          payload = parsed.data;
          break;
        }
        lastError = 'submitted payload failed validation after acceptance';
        break;
      }
      if (result.status === 'step_limit') {
        feedback =
          'You stopped at the step limit without calling submit_review. Compact your notes and submit.';
        lastError = 'step limit reached';
        continue;
      }
      lastError = `agent ended without submitting (${result.status})`;
      break;
    }

    if (!payload) {
      logger.warn('weekly', 'weekly review failed', { lastError, runId });
      return finish('failed', {
        statsCreated: [],
        titlesGranted: [],
        needsMapUpdated: false,
        patternsRewritten: false,
        error: lastError || 'validation failed',
      });
    }

    // --- Persist: files first, then one SQLite transaction. ---
    await writeFile(
      deps.fs,
      'user/patterns.md',
      `<!-- description: observed behavior patterns, rewritten weekly -->\n# Patterns\n\n${payload.patterns_markdown.trim()}\n`,
      { compaction: true },
    );

    let needsMapUpdated = false;
    if (payload.needs_map) {
      const block = renderNeedsMap(payload.needs_map);
      try {
        await replaceSection(
          deps.fs,
          'user/profile.md',
          'Needs map',
          block.split('\n').slice(2).join('\n'),
        );
      } catch {
        await appendToSection(
          deps.fs,
          'user/profile.md',
          'Needs map',
          block.split('\n').slice(2).join('\n'),
        );
      }
      needsMapUpdated = true;
    }

    const statIds: string[] = [];
    const titlesGranted: string[] = [];
    withTransaction(db, () => {
      const stats = new StatsRepo(db);
      for (const s of payload.stat_proposals ?? []) {
        const id = `stat-${runId}-${s.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
        stats.create({
          id,
          name: s.name.trim(),
          description: s.description.trim(),
          evidence: s.evidence,
        });
        statIds.push(s.name.trim());
      }
      const titles = new TitlesRepo(db);
      for (const t of payload.title_proposals ?? []) {
        const granted = titles.grant({
          id: `title-${runId}-${t.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
          name: t.name.trim(),
          description: t.description.trim(),
          evidence: t.evidence,
        });
        if (granted) titlesGranted.push(t.name.trim());
      }
    });

    try {
      await regenerateMap(deps.fs);
    } catch (err) {
      logger.warn('weekly', 'map regeneration failed', { error: String(err) });
    }
    await appendDecision(
      deps.fs,
      `Weekly review: patterns rewritten${needsMapUpdated ? ', needs map retuned' : ''}` +
        `${statIds.length ? `, stat(s): ${statIds.join(', ')}` : ''}` +
        `${titlesGranted.length ? `, title(s): ${titlesGranted.join(', ')}` : ''}`,
      runId,
    ).catch(() => undefined);

    return finish('completed', {
      statsCreated: statIds,
      titlesGranted,
      needsMapUpdated,
      patternsRewritten: true,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logger.error('weekly', 'crashed', { error: message, runId });
    return finish('failed', {
      statsCreated: [],
      titlesGranted: [],
      needsMapUpdated: false,
      patternsRewritten: false,
      error: message,
    });
  }
}

function buildWeekDigest(db: SqlDatabase, today: string): string {
  const days = new DaysRepo(db);
  const lines: string[] = [];
  for (let i = 7; i >= 1; i--) {
    const date = addLocalDays(today, -i);
    const row = days.getByDate(date);
    if (!row) {
      lines.push(`${date}: no data`);
      continue;
    }
    let completed = 0;
    let total = 0;
    if (row.plan_id) {
      const counts = db.all<{ state: string; n: number }>(
        'SELECT state, COUNT(*) as n FROM quests WHERE plan_id = ? GROUP BY state',
        [row.plan_id],
      );
      for (const c of counts) {
        total += c.n;
        if (c.state === 'completed') completed += c.n;
      }
    }
    lines.push(`${date}: ${row.state}${row.plan_id ? ` — ${completed}/${total} quests` : ''}`);
  }
  return lines.join('\n');
}

function calibrationSummary(db: SqlDatabase): string {
  const errors = new PredictionsRepo(db).recentDayErrors(30);
  if (errors.length === 0) return 'no prediction history yet';
  const mean = errors.reduce((a, e) => a + e.error, 0) / errors.length;
  const direction =
    mean > 0.05 ? 'over-predicts' : mean < -0.05 ? 'under-predicts' : 'well-calibrated';
  return `${direction} (mean error ${mean.toFixed(2)} over ${errors.length} days)`;
}

function compactionObservations(db: SqlDatabase): Observation[] {
  return db
    .all<{ local_date: string; closed_at: number | null; debrief_json: string | null }>(
      `SELECT local_date, closed_at, debrief_json FROM days
       WHERE debrief_json IS NOT NULL ORDER BY local_date DESC LIMIT 30`,
    )
    .flatMap((row) => {
      try {
        const parsed = JSON.parse(row.debrief_json!) as { note?: unknown };
        return typeof parsed.note === 'string' && parsed.note.trim()
          ? [
              {
                id: `debrief:${row.local_date}`,
                date: row.local_date,
                text: parsed.note.trim(),
                createdAt: row.closed_at ?? 0,
              },
            ]
          : [];
      } catch {
        return [];
      }
    });
}

function buildCorpus(db: SqlDatabase): string[] {
  const quests = db
    .all<{ title: string }>(
      `SELECT title FROM quests WHERE state = 'completed' ORDER BY rowid DESC LIMIT 200`,
    )
    .map((r) => r.title);
  const notes = db
    .all<{ debrief_json: string | null }>(
      `SELECT debrief_json FROM days WHERE debrief_json IS NOT NULL ORDER BY local_date DESC LIMIT 30`,
    )
    .map((r) => {
      try {
        const parsed = JSON.parse(r.debrief_json!) as { note?: string };
        return parsed.note ?? '';
      } catch {
        return '';
      }
    })
    .filter(Boolean);
  return [...quests, ...notes];
}

async function safeMap(fs: MemoryFs): Promise<string> {
  try {
    return await fs.read('MAP.md');
  } catch {
    return '# MAP\n(unavailable)';
  }
}
