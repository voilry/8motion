/**
 * User-controlled export and reset. Export deliberately contains no secure
 * store secrets: the API key is not represented in either SQLite or this JSON.
 * Reset removes the game journey while preserving AI connection preferences.
 */
import type { SqlDatabase } from '../data/db/driver';
import { withTransaction } from '../data/db/driver';
import type { MemoryFs } from '../ai/memory/fs';
import { regenerateMap } from '../ai/memory/map';

export interface ExportedData {
  format: '8motion-export';
  version: 1;
  exportedAt: string;
  tables: Record<string, Record<string, unknown>[]>;
  memory: Record<string, string>;
}

export interface ResetSummary {
  tablesReset: number;
  memoryFilesDeleted: number;
}

const USER_MEMORY_ROOTS = ['user', 'world', 'scratch', 'quests', 'ops'] as const;
const PRESERVE_SETTING_PREFIXES = ['ai_'] as const;

export async function exportUserData(db: SqlDatabase, fs: MemoryFs): Promise<ExportedData> {
  const tables: ExportedData['tables'] = {};
  const names = db.all<{ name: string }>(
    `SELECT name FROM sqlite_master
     WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
     ORDER BY name`,
  );
  for (const { name } of names) {
    // Table names come from sqlite_master, not from caller input. Quote them.
    const quoted = `"${name.replace(/"/g, '""')}"`;
    tables[name] = db.all<Record<string, unknown>>(`SELECT * FROM ${quoted}`);
  }

  const memory: Record<string, string> = {};
  for (const path of await fs.listRecursive('')) {
    memory[path] = await fs.read(path);
  }

  return {
    format: '8motion-export',
    version: 1,
    exportedAt: new Date().toISOString(),
    tables,
    memory,
  };
}

/** Filename suggestion for the share sheet. */
export function exportFilename(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
  return `8motion-export-${stamp}.json`;
}

async function deleteMemoryTree(fs: MemoryFs, root: string): Promise<number> {
  let deleted = 0;
  for (const path of await fs.listRecursive(root)) {
    await fs.remove(path);
    deleted += 1;
  }
  return deleted;
}

export async function resetProgress(db: SqlDatabase, fs: MemoryFs): Promise<ResetSummary> {
  // Remove mutable memory first. If this fails, leave SQLite untouched so the
  // user's data remains coherent and recoverable.
  let memoryFilesDeleted = 0;
  for (const root of USER_MEMORY_ROOTS) {
    memoryFilesDeleted += await deleteMemoryTree(fs, root);
  }

  const tables = db.all<{ name: string }>(
    `SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`,
  );
  db.exec('PRAGMA foreign_keys = OFF');
  try {
    withTransaction(db, () => {
      for (const { name } of tables) {
        if (name === 'settings') continue;
        const quoted = `"${name.replace(/"/g, '""')}"`;
        db.run(`DELETE FROM ${quoted}`);
      }
      // Keep only provider endpoint/model/provider flags. Keys never live here.
      db.run(
        `DELETE FROM settings WHERE NOT (${PRESERVE_SETTING_PREFIXES.map(() => `key LIKE ? ESCAPE '\\'`).join(' OR ')})`,
        PRESERVE_SETTING_PREFIXES.map((prefix) => `${prefix.replace(/_/g, '\\_')}%`),
      );
      // Fresh progress/gate singletons, matching migration 001.
      db.run('INSERT INTO progress (id, updated_at) VALUES (1, ?)', [Date.now()]);
      db.run('INSERT INTO gate_state (id) VALUES (1)');
    });
  } finally {
    db.exec('PRAGMA foreign_keys = ON');
  }

  // MAP.md may reference deleted memory files; regenerate it when possible.
  try {
    await regenerateMap(fs);
  } catch {
    // A missing MAP is repairable on the next memory write; do not roll back the reset.
  }

  return { tablesReset: tables.length, memoryFilesDeleted };
}
