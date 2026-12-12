/**
 * expo-sqlite-backed driver for the app (sync APIs). The database file
 * lives in the app's document directory.
 */
import * as SQLite from 'expo-sqlite';
import type { SqlDatabase, SqlParam, SqlRunResult } from './driver';

export const DB_NAME = '8motion.db';

export function createExpoDatabase(name: string = DB_NAME): SqlDatabase {
  const inner = SQLite.openDatabaseSync(name);
  return {
    exec(sql: string) {
      inner.execSync(sql);
    },
    run(sql: string, params: SqlParam[] = []): SqlRunResult {
      const r = inner.runSync(sql, params as SQLite.SQLiteBindParams);
      return { changes: r.changes, lastInsertRowId: r.lastInsertRowId };
    },
    all<T>(sql: string, params: SqlParam[] = []): T[] {
      return inner.getAllSync<T>(sql, params as SQLite.SQLiteBindParams);
    },
    first<T>(sql: string, params: SqlParam[] = []): T | undefined {
      return inner.getFirstSync<T>(sql, params as SQLite.SQLiteBindParams) ?? undefined;
    },
    close() {
      inner.closeSync();
    },
  };
}
