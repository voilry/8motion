/**
 * Database integrity gate. A damaged SQLite file is reported as a typed
 * error so boot can offer backup-then-reset instead of a generic failure.
 */
import type { SqlDatabase } from './driver';
import { applyPragmas } from './driver';
import { migrate } from './migrate';

/**
 * Open a database through the supplied opener, verify integrity, apply
 * pragmas and run migrations. Integrity/open failures that look like damage
 * become DatabaseCorruptionError; the failed handle is closed first.
 */
export function initializeDatabase(open: () => SqlDatabase): SqlDatabase {
  let db: SqlDatabase | null = null;
  try {
    db = open();
    verifyDatabaseIntegrity(db);
    applyPragmas(db);
    migrate(db);
    return db;
  } catch (error) {
    try {
      db?.close();
    } catch {
      // Closing a half-open/corrupt handle is best effort.
    }
    if (isDatabaseCorruptionError(error)) throw error;
    if (looksLikeCorruptionError(error)) {
      throw new DatabaseCorruptionError(error instanceof Error ? error.message : String(error));
    }
    throw error;
  }
}

export class DatabaseCorruptionError extends Error {
  readonly code = 'DB_CORRUPTION';
  readonly detail: string;

  constructor(detail: string) {
    super(`Database integrity check failed: ${detail}`);
    this.name = 'DatabaseCorruptionError';
    this.detail = detail;
  }
}

export function isDatabaseCorruptionError(error: unknown): error is DatabaseCorruptionError {
  return (
    error instanceof DatabaseCorruptionError ||
    (typeof error === 'object' &&
      error !== null &&
      (error as { code?: unknown }).code === 'DB_CORRUPTION')
  );
}

/**
 * Run SQLite's quick_check. Corrupt files either return a non-"ok" row or
 * throw while reading; both become DatabaseCorruptionError.
 */
export function verifyDatabaseIntegrity(db: SqlDatabase): void {
  let rows: Record<string, unknown>[];
  try {
    rows = db.all<Record<string, unknown>>('PRAGMA quick_check');
  } catch (error) {
    throw new DatabaseCorruptionError(error instanceof Error ? error.message : String(error));
  }
  const results = rows
    .map((row) => Object.values(row)[0])
    .filter((value): value is string => typeof value === 'string');
  if (results.length === 0) return;
  if (results.length === 1 && results[0] === 'ok') return;
  throw new DatabaseCorruptionError(results.slice(0, 3).join('; '));
}

/**
 * Error strings SQLite/native produce when opening a damaged file before
 * quick_check can run. Only these are reclassified as corruption; ordinary
 * I/O or programming errors keep their original type.
 */
export function looksLikeCorruptionError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /not a database|malformed|corrupt|wrong format|database disk image|file is encrypted/i.test(
    message,
  );
}
