/**
 * Interrupt outcome flow shared by the JS route and native event drain.
 * Acceptance starts the authored quest; rewards are still paid only by the
 * day-close engine. Decline/expiry are terminal failed outcomes at close.
 */
import type { SqlDatabase } from '../data/db/driver';
import { QuestsRepo, type QuestRow } from '../data/repositories/quests';
import type { QuestTimer } from '../engine/types';
import { declineQuest, expireQuest, startQuest } from './questActions';
import { recordInterruptOutcome } from './interrupts';

export type InterruptOutcomeResult = {
  ok: boolean;
  reason?: 'not_found' | 'not_interrupt' | 'not_open' | 'expired';
};

export function acceptInterrupt(
  db: SqlDatabase,
  questId: string,
  at: number = Date.now(),
): InterruptOutcomeResult {
  const row = new QuestsRepo(db).get(questId);
  if (!row) return { ok: false, reason: 'not_found' };
  if (row.kind !== 'interrupt') return { ok: false, reason: 'not_interrupt' };
  if (row.state === 'in_progress' || row.state === 'accepted') return { ok: true };
  if (row.state !== 'offered') return { ok: false, reason: 'not_open' };
  if (isInterruptExpired(row, at)) {
    expireQuest(db, questId, at);
    return { ok: false, reason: 'expired' };
  }
  const started = startQuest(db, questId, at);
  if (!started.ok) return { ok: false, reason: 'not_open' };
  recordInterruptOutcome(db, true, new Date(at));
  return { ok: true };
}

export function declineInterrupt(
  db: SqlDatabase,
  questId: string,
  at: number = Date.now(),
): InterruptOutcomeResult {
  const row = new QuestsRepo(db).get(questId);
  if (!row) return { ok: false, reason: 'not_found' };
  if (row.kind !== 'interrupt') return { ok: false, reason: 'not_interrupt' };
  if (row.state === 'declined') return { ok: true };
  if (row.state !== 'offered') return { ok: false, reason: 'not_open' };
  if (!declineQuest(db, questId, at).ok) return { ok: false, reason: 'not_open' };
  recordInterruptOutcome(db, false, new Date(at));
  return { ok: true };
}

export function expireInterrupt(
  db: SqlDatabase,
  questId: string,
  at: number = Date.now(),
): InterruptOutcomeResult {
  const row = new QuestsRepo(db).get(questId);
  if (!row) return { ok: false, reason: 'not_found' };
  if (row.kind !== 'interrupt') return { ok: false, reason: 'not_interrupt' };
  if (row.state === 'expired') return { ok: true };
  if (row.state !== 'offered' && row.state !== 'accepted') {
    return { ok: false, reason: 'not_open' };
  }
  return expireQuest(db, questId, at).ok ? { ok: true } : { ok: false, reason: 'not_open' };
}

/** Epoch deadline for an offered start_within interrupt, or null without one. */
export function interruptExpiryMs(row: QuestRow): number | null {
  const timer = parseTimer(row.timer_json);
  if (timer?.type !== 'start_within' || typeof timer.minutes !== 'number') return null;
  const offeredAt = offeredAtMs(row);
  return offeredAt == null ? null : offeredAt + timer.minutes * 60_000;
}

export function isInterruptExpired(row: QuestRow, at: number = Date.now()): boolean {
  const deadline = interruptExpiryMs(row);
  return deadline != null && at >= deadline;
}

function offeredAtMs(row: QuestRow): number | null {
  if (!row.result_json) return null;
  try {
    const result = JSON.parse(row.result_json) as { offeredAt?: unknown };
    return typeof result.offeredAt === 'number' && Number.isFinite(result.offeredAt)
      ? result.offeredAt
      : null;
  } catch {
    return null;
  }
}

function parseTimer(raw: string | null): QuestTimer | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as QuestTimer;
  } catch {
    return null;
  }
}
