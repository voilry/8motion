/**
 * Question cards (agent.md T6.8, design.md 15.13).
 *
 * Cards are one-tap, dismissible and subordinate to the running quest. This
 * module owns all validation so the UI cannot persist malformed answers or
 * consume the daily budget twice by racing a double tap.
 */
import type { SqlDatabase } from '../data/db/driver';
import { withTransaction } from '../data/db/driver';
import { PlansRepo } from '../data/repositories/plans';
import { activeOverride } from './overrides';
import { QuestionsRepo, type QuestionRow } from '../data/repositories/quests';
import { EventLogRepo } from '../data/repositories/system';
import { appDayFor, readDayBoundary } from './appSettings';
import { addLocalDays, appDayStartMs } from '../engine/clock';
import { BUDGETS } from '../engine/constants';

export type QuestionAnswer = string | number | string[];

export type QuestionActionResult =
  | { ok: true }
  | {
      ok: false;
      reason:
        | 'not_found'
        | 'not_pending'
        | 'not_available'
        | 'invalid_answer'
        | 'cap_reached'
        | 'quest_running';
    };

export interface PresentedQuestion {
  row: QuestionRow;
  options: string[];
  min: number;
  max: number;
}

export type NextQuestion =
  | { status: 'question'; question: PresentedQuestion }
  | { status: 'quest_running' }
  | { status: 'cap_reached' }
  | { status: 'none' };

const DEFAULT_SLIDER = { min: 0, max: 10 };

function parseOptions(row: QuestionRow): string[] {
  try {
    const parsed = row.options_json ? (JSON.parse(row.options_json) as unknown) : [];
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

function present(row: QuestionRow): PresentedQuestion {
  return {
    row,
    options: parseOptions(row),
    min: row.min_value ?? DEFAULT_SLIDER.min,
    max: row.max_value ?? DEFAULT_SLIDER.max,
  };
}

function dayWindow(db: SqlDatabase, now: Date): { today: string; start: number; end: number } {
  const today = appDayFor(db, now);
  const boundary = readDayBoundary(db);
  const start = appDayStartMs(today, boundary);
  return { today, start, end: appDayStartMs(addLocalDays(today, 1), boundary) };
}

function isSealedOut(db: SqlDatabase, row: QuestionRow): boolean {
  const gated = db.first<{ n: number }>(
    `SELECT COUNT(*) AS n FROM sealed_events
     WHERE plan_id = ? AND type = 'question' AND payload_ref = ?
       AND local_date = ? AND state = 'sealed'`,
    [row.plan_id, row.local_key, row.local_date],
  );
  return (gated?.n ?? 0) > 0;
}

export function hasRunningQuest(db: SqlDatabase, now: Date = new Date()): boolean {
  const { today } = dayWindow(db, now);
  const row = db.first<{ n: number }>(
    `SELECT COUNT(*) AS n FROM quests WHERE local_date = ? AND state = 'in_progress'`,
    [today],
  );
  return (row?.n ?? 0) > 0;
}

export function nextQuestion(db: SqlDatabase, now: Date = new Date()): NextQuestion {
  if (activeOverride(db, now)) return { status: 'none' };
  if (hasRunningQuest(db, now)) return { status: 'quest_running' };

  const { today, start, end } = dayWindow(db, now);
  const plan = new PlansRepo(db).activeForDate(today);
  if (!plan) return { status: 'none' };

  const repo = new QuestionsRepo(db);
  const used = repo.answeredToday(today, start, end);
  const remaining = BUDGETS.questionCardsPerDay - used;
  if (remaining <= 0) return { status: 'cap_reached' };

  const candidates = repo.pending(plan.id, today);
  const visible = candidates.filter((row) => !isSealedOut(db, row));
  const next = visible[0];
  return next ? { status: 'question', question: present(next) } : { status: 'none' };
}

export function validateAnswer(row: QuestionRow, answer: unknown): answer is QuestionAnswer {
  const options = parseOptions(row);
  if (row.type === 'single') {
    return typeof answer === 'string' && options.includes(answer);
  }
  if (row.type === 'multi') {
    return (
      Array.isArray(answer) &&
      answer.length > 0 &&
      new Set(answer).size === answer.length &&
      answer.every((item) => typeof item === 'string' && options.includes(item))
    );
  }
  if (row.type === 'ranking') {
    if (!Array.isArray(answer) || answer.length !== options.length) return false;
    const normalized = [...answer].sort();
    const expected = [...options].sort();
    return (
      answer.every((item) => typeof item === 'string') &&
      normalized.every((v, i) => v === expected[i])
    );
  }
  if (row.type === 'slider') {
    if (typeof answer !== 'number' || !Number.isFinite(answer)) return false;
    const min = row.min_value ?? DEFAULT_SLIDER.min;
    const max = row.max_value ?? DEFAULT_SLIDER.max;
    return answer >= min && answer <= max;
  }
  if (row.type === 'text') {
    return typeof answer === 'string' && answer.trim().length > 0 && answer.trim().length <= 500;
  }
  return false;
}

function pendingVisible(db: SqlDatabase, id: string, today: string): QuestionRow | null {
  const row = new QuestionsRepo(db).get(id);
  return row && row.state === 'pending' && row.local_date === today && !isSealedOut(db, row)
    ? row
    : null;
}

function remainingQuestionSlots(db: SqlDatabase, now: Date): number {
  const { today, start, end } = dayWindow(db, now);
  const used = new QuestionsRepo(db).answeredToday(today, start, end);
  return Math.max(0, BUDGETS.questionCardsPerDay - used);
}

export function answerQuestion(
  db: SqlDatabase,
  id: string,
  answer: unknown,
  now: Date = new Date(),
): QuestionActionResult {
  if (activeOverride(db, now)) return { ok: false, reason: 'not_available' };
  if (hasRunningQuest(db, now)) return { ok: false, reason: 'quest_running' };
  const { today } = dayWindow(db, now);
  const row = pendingVisible(db, id, today);
  if (!row) return { ok: false, reason: 'not_available' };
  if (!validateAnswer(row, answer)) return { ok: false, reason: 'invalid_answer' };
  if (remainingQuestionSlots(db, now) <= 0) return { ok: false, reason: 'cap_reached' };

  let changed = false;
  withTransaction(db, () => {
    changed = new QuestionsRepo(db).answer(id, JSON.stringify(answer), now.getTime());
    if (changed) {
      new EventLogRepo(db).append(
        'question_answered',
        {
          questionId: id,
          type: row.type,
          prompt: row.prompt,
          answer,
          targetFile: row.target_file,
          reason: row.reason,
        },
        now.getTime(),
      );
    }
  });
  return changed ? { ok: true } : { ok: false, reason: 'not_pending' };
}

export function skipQuestion(
  db: SqlDatabase,
  id: string,
  now: Date = new Date(),
): QuestionActionResult {
  if (activeOverride(db, now)) return { ok: false, reason: 'not_available' };
  if (hasRunningQuest(db, now)) return { ok: false, reason: 'quest_running' };
  const { today } = dayWindow(db, now);
  const row = pendingVisible(db, id, today);
  if (!row) return { ok: false, reason: 'not_available' };
  if (remainingQuestionSlots(db, now) <= 0) return { ok: false, reason: 'cap_reached' };

  let changed = false;
  withTransaction(db, () => {
    changed = new QuestionsRepo(db).skip(id, now.getTime());
    if (changed) {
      new EventLogRepo(db).append(
        'question_skipped',
        {
          questionId: id,
          type: row.type,
          prompt: row.prompt,
          targetFile: row.target_file,
          reason: row.reason,
        },
        now.getTime(),
      );
    }
  });
  return changed ? { ok: true } : { ok: false, reason: 'not_pending' };
}
