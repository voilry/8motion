/**
 * Awakening onboarding: resumable draft storage, completion detection and
 * finalization into the first plan.
 *
 * Resumability is deliberate. Every scene persists as it goes, and completion
 * is inferred from durable artifacts so a killed process can resume without
 * paying for a second AI run after a plan was already created.
 */
import type { SqlDatabase } from '../data/db/driver';
import { MetaRepo, SettingsRepo } from '../data/repositories/settings';
import { addLocalDays } from '../engine/clock';
import {
  appDayFor,
  changeMode,
  changePersona,
  readDayBoundary,
  scheduledPlanDates,
} from './appSettings';
import { archiveLetter } from '../ai/memory/letters';
import { runAwakening, type AwakeningStatus } from '../ai/awakening';
import type { ChatClient } from '../ai/agent/loop';
import type { MemoryFs } from '../ai/memory/fs';
import type { LocalDate, Mode, Persona } from '../engine/types';

export const AWAKENING_DRAFT_KEY = 'awakening_draft';
export const ONBOARDING_COMPLETE_KEY = 'onboarding.completed';

export interface AwakeningDraft {
  version: 1;
  step: number;
  answers: Record<string, string>;
  letter: string;
  goals: string[];
  mode: Mode;
  persona: Persona;
  assessmentIndex: number;
  permissionStates: Record<string, 'unknown' | 'granted' | 'denied' | 'unavailable' | 'skipped'>;
}

export const DEFAULT_AWAKENING_DRAFT: AwakeningDraft = {
  version: 1,
  step: 0,
  answers: {},
  letter: '',
  goals: [],
  mode: 'standard',
  persona: 'default',
  assessmentIndex: 0,
  permissionStates: {},
};

export class InvalidAwakeningDraft extends Error {}

const MODES: readonly Mode[] = ['standard', 'hard', 'no_mercy'];
const PERSONAS: readonly Persona[] = ['default', 'sarcastic', 'cute'];

function cleanString(value: unknown, max: number): string {
  return typeof value === 'string' ? value.slice(0, max) : '';
}

function cleanDraft(value: unknown): AwakeningDraft {
  const raw = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const answersRaw = raw.answers && typeof raw.answers === 'object' ? raw.answers : {};
  const answers: Record<string, string> = {};
  for (const [key, answer] of Object.entries(answersRaw as Record<string, unknown>)) {
    const safeKey = cleanString(key, 240).trim();
    if (safeKey) answers[safeKey] = cleanString(answer, 1200);
  }
  const goalsRaw = Array.isArray(raw.goals) ? raw.goals : [];
  const goals = goalsRaw
    .map((goal) => cleanString(goal, 160).trim())
    .filter(Boolean)
    .slice(0, 2);
  const mode = MODES.includes(raw.mode as Mode) ? (raw.mode as Mode) : 'standard';
  const persona = PERSONAS.includes(raw.persona as Persona) ? (raw.persona as Persona) : 'default';
  const permissionRaw =
    raw.permissionStates && typeof raw.permissionStates === 'object'
      ? (raw.permissionStates as Record<string, unknown>)
      : {};
  const permissionStates: AwakeningDraft['permissionStates'] = {};
  for (const [key, state] of Object.entries(permissionRaw)) {
    if (['unknown', 'granted', 'denied', 'unavailable', 'skipped'].includes(String(state))) {
      permissionStates[cleanString(key, 40)] = state as AwakeningDraft['permissionStates'][string];
    }
  }
  const assessmentIndex = Number.isInteger(raw.assessmentIndex)
    ? Math.max(0, Math.min(20, raw.assessmentIndex as number))
    : 0;
  const step = Number.isInteger(raw.step) ? Math.max(0, Math.min(20, raw.step as number)) : 0;
  return {
    version: 1,
    step,
    answers,
    letter: cleanString(raw.letter, 8000),
    goals,
    mode,
    persona,
    assessmentIndex,
    permissionStates,
  };
}

export function loadAwakeningDraft(db: SqlDatabase): AwakeningDraft {
  return cleanDraft(new SettingsRepo(db).get<unknown>(AWAKENING_DRAFT_KEY));
}

export function saveAwakeningDraft(
  db: SqlDatabase,
  patch: Partial<Omit<AwakeningDraft, 'version'>>,
): AwakeningDraft {
  const merged = cleanDraft({ ...loadAwakeningDraft(db), ...patch, version: 1 });
  new SettingsRepo(db).set(AWAKENING_DRAFT_KEY, merged);
  return merged;
}

export function clearAwakeningDraft(db: SqlDatabase): void {
  new SettingsRepo(db).delete(AWAKENING_DRAFT_KEY);
}

export interface OnboardingStatus {
  complete: boolean;
  /** True when existing
   * Phase 5-era progress was detected and marked complete automatically. */
  legacyExistingUser: boolean;
}

export function onboardingStatus(db: SqlDatabase): OnboardingStatus {
  const meta = new MetaRepo(db);
  if (meta.get(ONBOARDING_COMPLETE_KEY) === '1') {
    return { complete: true, legacyExistingUser: false };
  }
  const existing = db.first<{ used: number }>(
    `SELECT (
       (SELECT COUNT(*) FROM days) +
       (SELECT COUNT(*) FROM plans) +
       (SELECT COUNT(*) FROM quests) +
       (SELECT COUNT(*) FROM stats) +
       (SELECT COUNT(*) FROM codex_sets)
     ) AS used`,
  );
  if ((existing?.used ?? 0) > 0) {
    meta.set(ONBOARDING_COMPLETE_KEY, '1');
    return { complete: true, legacyExistingUser: true };
  }
  return { complete: false, legacyExistingUser: false };
}

export function needsAwakening(db: SqlDatabase): boolean {
  return !onboardingStatus(db).complete;
}

function completedAwakeningPlan(
  db: SqlDatabase,
): { runId: string; planId: string; status: 'success' | 'fallback' } | null {
  const row = db.first<{ run_id: string; plan_id: string; status: 'success' | 'fallback' }>(
    `SELECT r.id AS run_id, p.id AS plan_id, r.status
       FROM ai_runs r
       JOIN plans p
       WHERE r.kind = 'awakening' AND r.status IN ('success', 'fallback')
       ORDER BY p.created_at DESC, COALESCE(r.finished_at, r.started_at) DESC
       LIMIT 1`,
  );
  return row ? { runId: row.run_id, planId: row.plan_id, status: row.status } : null;
}

export interface FinalizeAwakeningOptions {
  now?: Date;
  boundaryHour?: number;
  /** Test/runtime seam; production builds a configured live or mock provider. */
  provider?: ChatClient;
  /** Test/runtime seam; production uses the Expo memory filesystem. */
  fs?: MemoryFs;
  seed?: string;
}

export interface FinalizedAwakening {
  status: AwakeningStatus;
  planId: string | null;
  reusedExistingRun: boolean;
  archivePath: string | null;
  /** First day of the created plan; also stored as reveal_pending_date. */
  revealDate: LocalDate | null;
}

export async function finalizeAwakening(
  db: SqlDatabase,
  options: FinalizeAwakeningOptions = {},
): Promise<FinalizedAwakening> {
  const draft = loadAwakeningDraft(db);
  const answered = Object.values(draft.answers).some((answer) => answer.trim().length > 0);
  if (!answered) throw new InvalidAwakeningDraft('Answer at least one assessment question first.');

  const now = options.now ?? new Date();
  const boundary = options.boundaryHour ?? readDayBoundary(db);
  const appDay = appDayFor(db, now);
  const memory = options.fs ?? (await import('./memoryFs')).createExpoMemoryFs();
  const archived = draft.letter ? await archiveLetter(memory, draft.letter, now, boundary) : null;
  const firstPlanDate = addLocalDays(appDay, 1);
  const forDates = scheduledPlanDates(db, firstPlanDate);
  const revealDate = forDates[0]!;

  // A prior attempt may have persisted the plan but died before marking the
  // draft complete. Reuse that exact result instead of charging for another.
  const existing = completedAwakeningPlan(db);
  if (existing) {
    new SettingsRepo(db).set('reveal_pending_date', revealDate);
    new MetaRepo(db).set(ONBOARDING_COMPLETE_KEY, '1');
    clearAwakeningDraft(db);
    return {
      status: existing.status === 'success' ? 'completed' : 'fallback',
      planId: existing.planId,
      reusedExistingRun: true,
      archivePath: archived?.archivePath ?? null,
      revealDate,
    };
  }

  changeMode(db, draft.mode, now.getTime());
  changePersona(db, draft.persona);
  const configured = options.provider
    ? { client: options.provider, kind: 'injected' as const }
    : await (await import('./provider')).configuredProvider(db);
  const result = await runAwakening({
    db,
    provider: configured.client,
    fs: memory,
    now,
    boundaryHour: boundary,
    forDates,
    seed: options.seed,
    input: {
      answers: draft.answers,
      letter: draft.letter.trim().length > 0 ? draft.letter : null,
      mode: draft.mode,
      persona: draft.persona,
      goals: draft.goals,
    },
  });

  if (result.status !== 'completed' && result.status !== 'fallback') {
    return {
      status: result.status,
      planId: null,
      reusedExistingRun: false,
      archivePath: archived?.archivePath ?? null,
      revealDate: null,
    };
  }
  new SettingsRepo(db).set('reveal_pending_date', revealDate);
  new MetaRepo(db).set(ONBOARDING_COMPLETE_KEY, '1');
  clearAwakeningDraft(db);
  return {
    status: result.status,
    planId: result.planId ?? null,
    reusedExistingRun: false,
    archivePath: archived?.archivePath ?? null,
    revealDate,
  };
}
