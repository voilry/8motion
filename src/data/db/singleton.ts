/**
 * App-wide database singleton. Opens the expo-sqlite database, applies
 * pragmas and runs pending migrations exactly once per process.
 *
 * Boot path: `getDatabase()` at the top of the root layout (T5.1) before
 * rendering, then `hydrateFromDatabase` (src/state/hydrate.ts).
 */
import type { SqlDatabase } from './driver';
import { applyPragmas } from './driver';
import { migrate } from './migrate';
import { createExpoDatabase, DB_NAME } from './expoSqlite';

let instance: SqlDatabase | null = null;

export function getDatabase(): SqlDatabase {
  if (!instance) {
    const db = createExpoDatabase(DB_NAME);
    applyPragmas(db);
    migrate(db);
    instance = db;
  }
  return instance;
}

/** Test seam: drop the cached instance (does not delete the file). */
export function resetDatabaseSingleton(): void {
  instance?.close();
  instance = null;
}
