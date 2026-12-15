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

  listByPlan(planId: string): QuestRow[] {
    return this.db.all<QuestRow>(
      'SELECT * FROM quests WHERE plan_id = ? ORDER BY dungeon_id, floor_index, rowid',
      [planId],
    );
  }

  listOpenByPlan(planId: string): QuestRow[] {
    return this.db.all<QuestRow>(
      `SELECT * FROM quests WHERE plan_id = ? AND state IN ('offered', 'accepted', 'in_progress')`,
      [planId],
    );
  }

  /** Expire everything still open; returns how many rows changed. */
  expireOpen(planId: string): number {
    const result = this.db.run(
      `UPDATE quests SET state = 'expired', ended_at = ?
       WHERE plan_id = ? AND state IN ('offered', 'accepted', 'in_progress')`,
      [Date.now(), planId],
    );
    return result.changes;
  }
}

export class SealedEventsRepo {
  constructor(private readonly db: SqlDatabase) {}

  dueToFire(
    now: number,
  ): Array<{ id: string; type: string; payload_ref: string; condition_json: string }> {
    return this.db.all(
      `SELECT id, type, payload_ref, condition_json FROM sealed_events
       WHERE state = 'sealed' AND fire_at IS NOT NULL AND fire_at <= ?`,
      [now],
    );
  }

  pending(): Array<{
    id: string;
    type: string;
    payload_ref: string;
    condition_json: string;
    fire_at: number | null;
  }> {
    return this.db.all(
      `SELECT id, type, payload_ref, condition_json, fire_at FROM sealed_events WHERE state = 'sealed'`,
    );
  }

  markFired(id: string, at: number): void {
    this.db.run(`UPDATE sealed_events SET state = 'fired', fired_at = ? WHERE id = ?`, [at, id]);
  }
}

export class QuestionsRepo {
  constructor(private readonly db: SqlDatabase) {}

  pending(
    planId?: string,
  ): Array<{
    id: string;
    type: string;
    prompt: string;
    options_json: string | null;
    target_file: string;
    reason: string;
  }> {
    const where = planId ? `AND plan_id = ?` : '';
    return this.db.all(
      `SELECT id, type, prompt, options_json, target_file, reason FROM question_cards WHERE state = 'pending' ${where} ORDER BY rowid`,
      planId ? [planId] : [],
    );
  }

  answer(id: string, answerJson: string): void {
    this.db.run(
      `UPDATE question_cards SET state = 'answered', answer_json = ?, answered_at = ? WHERE id = ?`,
      [answerJson, Date.now(), id],
    );
  }

  skip(id: string): void {
    this.db.run(`UPDATE question_cards SET state = 'skipped' WHERE id = ?`, [id]);
  }
}
