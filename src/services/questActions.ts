/**
 * Quest actions used by the screens: start, complete, and the expiry sweep.
 * All writes go through the quest state machine; rewards are NOT paid here —
 * the day close pays out exactly once via the engine facade (see closeDay.ts).
 */
import type { SqlDatabase } from '../data/db/driver';
import { QuestsRepo } from '../data/repositories/quests';
import { ProgressRepo } from '../data/repositories/progress';
import { transitionQuest, questDeadline } from '../engine/quest/machine';
import { pickReply } from '../engine/replies/picker';
import { evaluateSealedEvents } from './sealedEvents';
import { announceQuestCompletionMoments } from './bigMoments';
import type { QuestTimer, ReplyLines } from '../engine/types';

export interface StartResult {
  ok: boolean;
  reason?: 'not_startable' | 'not_found';
}

/** offered|accepted → in_progress. Accepted→started happens in one tap. */
export function startQuest(
  db: SqlDatabase,
  questId: string,
  now: number = Date.now(),
): StartResult {
  const row = new QuestsRepo(db).get(questId);
  if (!row) return { ok: false, reason: 'not_found' };
  let state = row.state;
  if (state === 'offered') {
    state = transitionQuest(state, 'accept');
  }
  if (state !== 'accepted') return { ok: false, reason: 'not_startable' };
  const started = transitionQuest(state, 'start');
  new QuestsRepo(db).setState(questId, started, { startedAt: now });
  return { ok: true };
}

export interface TerminalResult {
  ok: boolean;
  reason?: 'not_open' | 'not_found';
}

/** offered → declined. Used by interrupt decline and native action replay. */
export function declineQuest(
  db: SqlDatabase,
  questId: string,
  now: number = Date.now(),
): TerminalResult {
  const repo = new QuestsRepo(db);
  const row = repo.get(questId);
  if (!row) return { ok: false, reason: 'not_found' };
  if (row.state !== 'offered') return { ok: false, reason: 'not_open' };
  repo.setState(questId, transitionQuest(row.state, 'decline'), {
    endedAt: now,
    resultJson: mergeResult(row.result_json, { outcome: 'declined', endedAt: now }),
  });
  return { ok: true };
}

/** offered|accepted|in_progress → expired, through the same state machine. */
export function expireQuest(
  db: SqlDatabase,
  questId: string,
  now: number = Date.now(),
): TerminalResult {
  const repo = new QuestsRepo(db);
  const row = repo.get(questId);
  if (!row) return { ok: false, reason: 'not_found' };
  if (row.state !== 'offered' && row.state !== 'accepted' && row.state !== 'in_progress') {
    return { ok: false, reason: 'not_open' };
  }
  repo.setState(questId, transitionQuest(row.state, 'expire'), {
    endedAt: now,
    resultJson: mergeResult(row.result_json, { outcome: 'expired', endedAt: now }),
  });
  return { ok: true };
}

export interface CompletionResult {
  ok: boolean;
  reason?: 'not_in_progress' | 'not_found';
  /** Pre-written reply line picked for this completion, if the plan provided one. */
  line: string | null;
  wasBoss: boolean;
  /** True when the quest was completed past its deadline. */
  late: boolean;
}

/** in_progress → completed. No ledger writes here — payout happens at day close. */
export function completeQuest(
  db: SqlDatabase,
  questId: string,
  now: number = Date.now(),
): CompletionResult {
  const repo = new QuestsRepo(db);
  const row = repo.get(questId);
  if (!row) return { ok: false, reason: 'not_found', line: null, wasBoss: false, late: false };
  if (row.state !== 'in_progress') {
    return { ok: false, reason: 'not_in_progress', line: null, wasBoss: false, late: false };
  }
  const deadlineForLine = finishDeadlineMs(row.timer_json, row.started_at);
  const willBeLate = deadlineForLine != null && now > deadlineForLine;
  const progressNow = new ProgressRepo(db).get();
  const reply = pickReply(safeLines(row.lines_json), {
    outcome: willBeLate ? 'late' : 'on_time',
    isBossClear: row.is_boss === 1,
    streak: progressNow.streak + 1,
  });
  repo.setState(questId, 'completed', {
    endedAt: now,
    resultJson: JSON.stringify({ line: reply, late: willBeLate }),
  });

  // Clearing a floor can unseal hidden content (e.g. "N floors before 15:00").
  evaluateSealedEvents(db, new Date(now));
  // Big moments: boss clear, and dungeon cleared when every floor is done.
  announceQuestCompletionMoments(db, row);

  return { ok: true, line: reply, wasBoss: row.is_boss === 1, late: willBeLate };
}

/**
 * Expire any in-progress quests whose finish_by deadline has passed.
 * Called on boot, on screen focus and at day close. Returns expired ids.
 */
export function sweepExpiredQuests(db: SqlDatabase, now: number = Date.now()): string[] {
  const rows = db.all<{ id: string; timer_json: string; started_at: number }>(
    `SELECT id, timer_json, started_at FROM quests
     WHERE state = 'in_progress' AND started_at IS NOT NULL`,
  );
  const expired: string[] = [];
  for (const row of rows) {
    const deadline = finishDeadlineMs(row.timer_json, row.started_at);
    if (deadline != null && now >= deadline) {
      new QuestsRepo(db).setState(row.id, 'expired', { endedAt: now });
      expired.push(row.id);
    }
  }
  return expired;
}

/** finish_by deadline in epoch ms, or null when not applicable. */
function finishDeadlineMs(timerJson: string | null, startedAt: number | null): number | null {
  if (startedAt == null || !timerJson) return null;
  let timer: QuestTimer;
  try {
    timer = JSON.parse(timerJson) as QuestTimer;
  } catch {
    return null;
  }
  if (timer.type !== 'finish_by') return null;
  // Same rule as the engine: the wall-clock deadline belongs to the day the
  // quest was started. A quest started after that time is already late.
  return questDeadline({ timer, startedAt, clockDate: new Date(startedAt) });
}

function mergeResult(raw: string | null, patch: Record<string, unknown>): string {
  let current: Record<string, unknown> = {};
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        current = parsed as Record<string, unknown>;
      }
    } catch {
      // Replace malformed display metadata, never the quest state itself.
    }
  }
  return JSON.stringify({ ...current, ...patch });
}

function safeLines(raw: string | null): ReplyLines {
  if (!raw) return {};
  try {
    return JSON.parse(raw) as ReplyLines;
  } catch {
    return {};
  }
}
