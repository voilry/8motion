/**
 * node:sqlite-backed driver for tests and scripts (never bundled in the app;
 * metro only sees this file if a test imports it). Node ≥ 22.5.
 */
import { DatabaseSync } from 'node:sqlite';
import type { SqlDatabase, SqlParam, SqlRunResult } from './driver';

export function createNodeSqliteDatabase(path: string = ':memory:'): SqlDatabase {
  const inner = new DatabaseSync(path);
  return {
    exec(sql: string) {
      inner.exec(sql);
    },
    run(sql: string, params: SqlParam[] = []): SqlRunResult {
      const stmt = inner.prepare(sql);
      const result = stmt.run(...(params as never[]));
      return {
        changes: Number(result.changes),
        lastInsertRowId: Number(result.lastInsertRowid),
      };
    },
    all<T>(sql: string, params: SqlParam[] = []): T[] {
      const stmt = inner.prepare(sql);
      return stmt.all(...(params as never[])) as T[];
    },
    first<T>(sql: string, params: SqlParam[] = []): T | undefined {
      const stmt = inner.prepare(sql);
      const row = stmt.get(...(params as never[]));
      return (row ?? undefined) as T | undefined;
    },
    close() {
      inner.close();
    },
  };
}
