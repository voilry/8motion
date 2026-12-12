/** Test helper: a fresh, migrated in-memory database. */
import { createNodeSqliteDatabase } from './db/nodeSqlite';
import { applyPragmas, type SqlDatabase } from './db/driver';
import { migrate } from './db/migrate';

export function freshTestDb(): SqlDatabase {
  const db = createNodeSqliteDatabase(':memory:');
  applyPragmas(db);
  migrate(db);
  return db;
}
