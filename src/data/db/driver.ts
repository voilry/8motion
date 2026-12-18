/**
 * Minimal synchronous SQLite driver interface.
 *
 * expo-sqlite's *Sync APIs map 1:1 onto this on device; tests run the same
 * repositories against node:sqlite. Keeping the surface tiny means the whole
 * data layer is exercisable in Jest without a device.
 */

export type SqlParam = string | number | Uint8Array | null;

export interface SqlRunResult {
  changes: number;
  lastInsertRowId: number;
}

export interface SqlDatabase {
  /** Execute one or more statements without parameters (DDL). */
  exec(sql: string): void;
  /** Execute a single parameterized statement. */
  run(sql: string, params?: SqlParam[]): SqlRunResult;
  all<T = Record<string, unknown>>(sql: string, params?: SqlParam[]): T[];
  first<T = Record<string, unknown>>(sql: string, params?: SqlParam[]): T | undefined;
  /** Close the database. */
  close(): void;
}

const txDepth = new WeakMap<SqlDatabase, number>();

/**
 * Run `fn` inside a transaction. Nested calls join the outer transaction
 * (no SAVEPOINTs — depth tracked here). Rolls back on any throw.
 */
export function withTransaction<T>(db: SqlDatabase, fn: () => T): T {
  const depth = txDepth.get(db) ?? 0;
  if (depth > 0) {
    txDepth.set(db, depth + 1);
    try {
      return fn();
    } finally {
      txDepth.set(db, depth);
    }
  }
  db.exec('BEGIN');
  txDepth.set(db, 1);
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  } finally {
    txDepth.set(db, 0);
  }
}

/** Convenience: pragma setup every connection should apply. */
export function applyPragmas(db: SqlDatabase): void {
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
}
