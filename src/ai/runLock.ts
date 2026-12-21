/**
 * Cross-cutting run lock for AI jobs, backed by the ai_runs table.
 *
 * Two callers (foreground nightly button, background auto-run) can race; the
 * database is the arbiter. A run row left in 'running' from a crash is
 * reclaimed after STALE_MS so the lock can never wedge forever.
 */
import type { SqlDatabase } from '../data/db/driver';
import { AiRunsRepo, type AiRunKind } from '../data/repositories/system';

export const RUN_LOCK_STALE_MS = 30 * 60 * 1000;

export interface RunLock {
  acquired: boolean;
  runId: string | null;
  /** Marks a stale 'running' row as failed so it no longer blocks. Internal. */
  reclaimed: number;
}

/** Reclaim running rows older than `staleMs`; returns how many were reclaimed. */
export function reclaimStaleRuns(
  db: SqlDatabase,
  kind: AiRunKind,
  now: number = Date.now(),
  staleMs: number = RUN_LOCK_STALE_MS,
): number {
  return db.run(
    `UPDATE ai_runs SET status = 'failed', error = 'reclaimed: stale running row', finished_at = ?
     WHERE kind = ? AND status = 'running' AND started_at < ?`,
    [now, kind, now - staleMs],
  ).changes;
}

/**
 * Check whether a kind is locked without acquiring it. Used by the background
 * auto-run worker, which closes the day before handing off to the nightly run
 * that takes the lock itself.
 */
export function isRunLocked(
  db: SqlDatabase,
  kind: AiRunKind,
  now: number = Date.now(),
  staleMs: number = RUN_LOCK_STALE_MS,
): boolean {
  reclaimStaleRuns(db, kind, now, staleMs);
  return new AiRunsRepo(db).hasRunning(kind);
}

export function acquireRunLock(
  db: SqlDatabase,
  kind: AiRunKind,
  now: number = Date.now(),
  staleMs: number = RUN_LOCK_STALE_MS,
): RunLock {
  const reclaimed = reclaimStaleRuns(db, kind, now, staleMs);

  const runs = new AiRunsRepo(db);
  if (runs.hasRunning(kind)) {
    return { acquired: false, runId: null, reclaimed };
  }
  const runId = `run-${kind}-${now}-${Math.random().toString(36).slice(2, 8)}`;
  runs.start(runId, kind, null, now);
  return { acquired: true, runId, reclaimed };
}
