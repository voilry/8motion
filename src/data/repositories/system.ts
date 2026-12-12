/**
 * System repositories: AI run bookkeeping, the event log, and predictions.
 */
import type { SqlDatabase } from '../db/driver';

export type AiRunKind = 'nightly' | 'weekly' | 'awakening' | 'midday';
export type AiRunStatus = 'running' | 'success' | 'fallback' | 'failed';

export class AiRunsRepo {
  constructor(private readonly db: SqlDatabase) {}

  start(id: string, kind: AiRunKind, model: string | null, startedAt: number = Date.now()): void {
    this.db.run(
      `INSERT INTO ai_runs (id, kind, started_at, model, tokens_in, tokens_out, status) VALUES (?, ?, ?, ?, 0, 0, 'running')`,
      [id, kind, startedAt, model],
    );
  }

  finish(id: string, result: { status: Exclude<AiRunStatus, 'running'>; tokensIn?: number; tokensOut?: number; error?: string; finishedAt?: number }): void {
    this.db.run(
      `UPDATE ai_runs SET status = ?, finished_at = ?, tokens_in = ?, tokens_out = ?, error = ? WHERE id = ?`,
      [
        result.status,
        result.finishedAt ?? Date.now(),
        result.tokensIn ?? 0,
        result.tokensOut ?? 0,
        result.error ?? null,
        id,
      ],
    );
  }

  recent(limit = 20): Array<{ id: string; kind: string; started_at: number; status: string; tokens_in: number; tokens_out: number }> {
    return this.db.all(
      'SELECT id, kind, started_at, status, tokens_in, tokens_out FROM ai_runs ORDER BY started_at DESC LIMIT ?',
      [limit],
    );
  }

  /** True while an unfinished run of this kind exists (double-run guard). */
  hasRunning(kind: AiRunKind): boolean {
    const row = this.db.first(`SELECT id FROM ai_runs WHERE kind = ? AND status = 'running' LIMIT 1`, [kind]);
    return row !== undefined;
  }
}

export class EventLogRepo {
  constructor(private readonly db: SqlDatabase) {}

  append(type: string, payload: unknown, at: number = Date.now()): void {
    this.db.run('INSERT INTO event_log (at, type, payload_json) VALUES (?, ?, ?)', [
      at,
      type,
      JSON.stringify(payload ?? null),
    ]);
  }

  recent(limit = 50): Array<{ at: number; type: string; payload: unknown }> {
    return this.db
      .all<{ at: number; type: string; payload_json: string | null }>(
        'SELECT at, type, payload_json FROM event_log ORDER BY id DESC LIMIT ?',
        [limit],
      )
      .map((r) => ({
        at: r.at,
        type: r.type,
        payload: r.payload_json ? JSON.parse(r.payload_json) : null,
      }));
  }
}

export class PredictionsRepo {
  constructor(private readonly db: SqlDatabase) {}

  record(input: { id: string; refType: 'quest' | 'day'; refId: string; predictedP: number; actual: number }): void {
    this.db.run(
      `INSERT INTO predictions (id, ref_type, ref_id, predicted_p, actual, error) VALUES (?, ?, ?, ?, ?, ?)`,
      [input.id, input.refType, input.refId, input.predictedP, input.actual, input.actual - input.predictedP],
    );
  }

  listForRef(refType: 'quest' | 'day', refId: string): Array<{ predicted_p: number; actual: number; error: number }> {
    return this.db.all(
      'SELECT predicted_p, actual, error FROM predictions WHERE ref_type = ? AND ref_id = ?',
      [refType, refId],
    );
  }

  recentDayErrors(limit = 30): Array<{ actual: number; error: number }> {
    return this.db.all(
      `SELECT actual, error FROM predictions WHERE ref_type = 'day' ORDER BY rowid DESC LIMIT ?`,
      [limit],
    );
  }
}

export class DecisionsRepo {
  constructor(private readonly db: SqlDatabase) {}

  append(text: string, runId?: string, at: number = Date.now()): void {
    this.db.run('INSERT INTO decisions (at, run_id, text) VALUES (?, ?, ?)', [at, runId ?? null, text]);
  }

  recent(limit = 30): Array<{ at: number; runId: string | null; text: string }> {
    return this.db
      .all<{ at: number; run_id: string | null; text: string }>(
        'SELECT at, run_id, text FROM decisions ORDER BY id DESC LIMIT ?',
        [limit],
      )
      .map((r) => ({ at: r.at, runId: r.run_id, text: r.text }));
  }
}

export class UsageDigestsRepo {
  constructor(private readonly db: SqlDatabase) {}

  save(id: string, dayId: string, digest: unknown): void {
    this.db.run(
      'INSERT INTO usage_digests (id, day_id, json) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET json = excluded.json',
      [id, dayId, JSON.stringify(digest)],
    );
  }

  get(id: string): unknown | undefined {
    const row = this.db.first<{ json: string }>('SELECT json FROM usage_digests WHERE id = ?', [id]);
    return row ? (JSON.parse(row.json) as unknown) : undefined;
  }
}
