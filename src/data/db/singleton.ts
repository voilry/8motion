/**
 * App-wide database singleton. Opens the expo-sqlite database, verifies
 * integrity, applies pragmas and runs pending migrations exactly once per
 * process.
 *
 * Boot path: `getDatabase()` at the top of the root layout (T5.1) before
 * rendering, then `hydrateFromDatabase` (src/state/hydrate.ts).
 */
import type { SqlDatabase } from './driver';
import { initializeDatabase } from './integrity';
import { createExpoDatabase, DB_NAME } from './expoSqlite';

let instance: SqlDatabase | null = null;

export function getDatabase(): SqlDatabase {
  if (!instance) {
    instance = initializeDatabase(() => createExpoDatabase(DB_NAME));
  }
  return instance;
}

/** Test seam: drop the cached instance (does not delete the file). */
export function resetDatabaseSingleton(): void {
  try {
    instance?.close();
  } catch {
    // A corrupt handle may already be closed or unusable.
  }
  instance = null;
}
