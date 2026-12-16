/**
 * Quests + sealed events + questions.
 */
import type { SqlDatabase } from '../db/driver';
import type { QuestState } from '../../engine/types';

export interface QuestRow {
  id: string;
  plan_id: string;
  dungeon_id: string | null;
  local_key: string;
  local_date: string;
  floor_index: number | null;
  is_boss: number;
  kind: string;
  title: string;
  objective: string | null;
  target_json: string;
  timer_json: string;
  state: QuestState;
  reward_json: string | null;
  stakes_json: string | null;
  cue: string | null;
  two_min_version: string | null;
  identity_vote: string | null;
  need_tag: string | null;
  effort_min: number;
  intensity: number;
  category: string | null;
  verification_json: string | null;
  predicted_p: number;
  lines_json: string | null;
  sealed: number;
  condition_json: string | null;
  window_json: string | null;
  started_at: number | null;
  ended_at: number | null;
  result_json: string | null;
}

export class QuestsRepo {
  constructor(private readonly db: SqlDatabase) {}

  setState(
    id: string,
    state: QuestState,
    patch: { startedAt?: number; endedAt?: number; resultJson?: string } = {},
  ): void {
    this.db.run(
      `UPDATE quests SET state = ?,
         started_at = COALESCE(?, started_at),
         ended_at = COALESCE(?, ended_at),
         result_json = COALESCE(?, result_json)
       WHERE id = ?`,
      [state, patch.startedAt ?? null, patch.endedAt ?? null, patch.resultJson ?? null, id],
    );
  }

  get(id: string): QuestRow | undefined {
    return this.db.first<QuestRow>('SELECT * FROM quests WHERE id = ?', [id]);
  }

  listByPlan(planId: string, localDate?: string): QuestRow[] {
    return this.db.all<QuestRow>(
      `SELECT * FROM quests WHERE plan_id = ? ${localDate ? 'AND local_date = ?' : ''}
       ORDER BY dungeon_id, floor_index, rowid`,
      localDate ? [planId, localDate] : [planId],
    );
  }

  listOpenByPlan(planId: string, localDate?: string): QuestRow[] {
    return this.db.all<QuestRow>(
      `SELECT * FROM quests WHERE plan_id = ? ${localDate ? 'AND local_date = ?' : ''}
       AND state IN ('offered', 'accepted', 'in_progress')`,
      localDate ? [planId, localDate] : [planId],
    );
  }

  /** Expire everything still open, optionally only for one plan day. */
  expireOpen(planId: string, localDate?: string): number {
    const result = this.db.run(
      `UPDATE quests SET state = 'expired', ended_at = ?
       WHERE plan_id = ? ${localDate ? 'AND local_date = ?' : ''}
       AND state IN ('offered', 'accepted', 'in_progress')`,
      localDate ? [Date.now(), planId, localDate] : [Date.now(), planId],
    );
    return result.changes;
  }
}

export class SealedEventsRepo {
  constructor(private readonly db: SqlDatabase) {}

  dueToFire(
    now: number,
  ): { id: string; type: string; payload_ref: string; condition_json: string }[] {
    return this.db.all(
      `SELECT id, type, payload_ref, condition_json FROM sealed_events
       WHERE state = 'sealed' AND fire_at IS NOT NULL AND fire_at <= ?`,
      [now],
    );
  }

  pending(): {
    id: string;
    type: string;
    payload_ref: string;
    condition_json: string;
    fire_at: number | null;
  }[] {
    return this.db.all(
      `SELECT id, type, payload_ref, condition_json, fire_at FROM sealed_events WHERE state = 'sealed'`,
    );
  }

  markFired(id: string, at: number): void {
    this.db.run(`UPDATE sealed_events SET state = 'fired', fired_at = ? WHERE id = ?`, [at, id]);
  }
}

export type QuestionState = 'pending' | 'answered' | 'skipped';

export interface QuestionRow {
  id: string;
  plan_id: string;
  local_key: string;
  local_date: string;
  type: string;
  prompt: string;
  options_json: string | null;
  min_value: number | null;
  max_value: number | null;
  target_file: string;
  reason: string;
  state: QuestionState;
  answer_json: string | null;
  answered_at: number | null;
}

export class QuestionsRepo {
  constructor(private readonly db: SqlDatabase) {}

  get(id: string): QuestionRow | undefined {
    return this.db.first<QuestionRow>('SELECT * FROM question_cards WHERE id = ?', [id]);
  }

  pending(planId?: string, localDate?: string): QuestionRow[] {
    const where = ["state = 'pending'"];
    const params: string[] = [];
    if (planId) {
      where.push('plan_id = ?');
      params.push(planId);
    }
    if (localDate) {
      where.push('local_date = ?');
      params.push(localDate);
    }
    return this.db.all<QuestionRow>(
      `SELECT * FROM question_cards WHERE ${where.join(' AND ')} ORDER BY rowid`,
      params,
    );
  }

  /** Marks answered only while pending; returns false for stale double taps. */
  answer(id: string, answerJson: string, answeredAt: number = Date.now()): boolean {
    const result = this.db.run(
      `UPDATE question_cards
       SET state = 'answered', answer_json = ?, answered_at = ?
       WHERE id = ? AND state = 'pending'`,
      [answerJson, answeredAt, id],
    );
    return result.changes === 1;
  }

  /** Marks skipped only while pending; returns false for stale double taps. */
  skip(id: string, answeredAt: number = Date.now()): boolean {
    const result = this.db.run(
      `UPDATE question_cards SET state = 'skipped', answered_at = ?
       WHERE id = ? AND state = 'pending'`,
      [answeredAt, id],
    );
    return result.changes === 1;
  }

  answeredToday(localDate: string, startMs: number, endMs: number): number {
    const row = this.db.first<{ n: number }>(
      `SELECT COUNT(*) AS n FROM question_cards
       WHERE local_date = ? AND answered_at >= ? AND answered_at < ?
         AND state IN ('answered', 'skipped')`,
      [localDate, startMs, endMs],
    );
    return row?.n ?? 0;
  }
}
