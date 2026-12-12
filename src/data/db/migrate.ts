/**
 * Migration runner: forward-only, tracked via PRAGMA user_version, each
 * migration applied inside a transaction so a failed migration never leaves
 * a half-applied schema.
 */
import type { SqlDatabase } from './driver';
import { withTransaction } from './driver';
import { MIGRATIONS } from './migrations';

export interface MigrationResult {
  from: number;
  to: number;
  applied: string[];
}

export function migrate(db: SqlDatabase): MigrationResult {
  const row = db.first<{ user_version: number }>('PRAGMA user_version');
  const from = row?.user_version ?? 0;
  const applied: string[] = [];

  for (const migration of MIGRATIONS) {
    if (migration.version <= from) continue;
    withTransaction(db, () => {
      for (const statement of migration.statements) {
        db.exec(statement);
      }
      // PRAGMA cannot take bind parameters; the value is our own integer.
      db.exec(`PRAGMA user_version = ${migration.version}`);
    });
    applied.push(`${migration.version}_${migration.name}`);
  }

  const to = Math.max(from, ...MIGRATIONS.map((m) => m.version), 0);
  return { from, to, applied };
}

/** Latest schema version the migrations create. */
export const SCHEMA_VERSION = MIGRATIONS.length === 0 ? 0 : Math.max(...MIGRATIONS.map((m) => m.version));
