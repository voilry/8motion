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

export type ResetFailureStage = 'memory' | 'database' | 'rollback';

/** Reset failed; `rollbackComplete` says whether original memory was restored. */
export class ResetProgressError extends Error {
  readonly stage: ResetFailureStage;
  readonly rollbackComplete: boolean;

  constructor(stage: ResetFailureStage, rollbackComplete: boolean, message: string) {
    super(message);
    this.name = 'ResetProgressError';
    this.stage = stage;
    this.rollbackComplete = rollbackComplete;
  }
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

async function snapshotUserMemory(fs: MemoryFs): Promise<Record<string, string>> {
  const snapshot: Record<string, string> = {};
  for (const root of USER_MEMORY_ROOTS) {
    for (const path of await fs.listRecursive(root)) {
      snapshot[path] = await fs.read(path);
    }
  }
  return snapshot;
}

/** Restore a snapshot; returns true only when every file was written back. */
async function restoreUserMemory(
  fs: MemoryFs,
  snapshot: Record<string, string>,
): Promise<boolean> {
  let complete = true;
  for (const [path, content] of Object.entries(snapshot)) {
    try {
      await fs.write(path, content);
    } catch {
      complete = false;
    }
  }
  return complete;
}

export async function resetProgress(db: SqlDatabase, fs: MemoryFs): Promise<ResetSummary> {
  // Snapshot before touching anything: memory files are removed outside the
  // SQLite transaction, so a DB or file failure must be able to put them back.
  let snapshot: Record<string, string>;
  try {
    snapshot = await snapshotUserMemory(fs);
  } catch {
    throw new ResetProgressError(
      'memory',
      true,
      'Could not read saved memory. Nothing was reset. Try again.',
    );
  }

  let memoryFilesDeleted = 0;
  try {
    for (const path of Object.keys(snapshot)) {
      await fs.remove(path);
      memoryFilesDeleted += 1;
    }
  } catch {
    const restored = await restoreUserMemory(fs, snapshot);
    throw new ResetProgressError(
      'memory',
      restored,
      restored
        ? 'Could not clear saved memory. Progress was not reset. Try again.'
        : 'Could not clear saved memory or restore it. Restart the app.',
    );
  }

  let tables: { name: string }[] = [];
  try {
    tables = db.all<{ name: string }>(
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
  } catch {
    const restored = await restoreUserMemory(fs, snapshot);
    throw new ResetProgressError(
      'database',
      restored,
      restored
        ? 'Could not reset progress. Nothing was changed. Try again.'
        : 'Could not reset progress or restore saved memory. Restart the app.',
    );
  }

  // MAP.md may reference deleted memory files; regenerate it when possible.
  try {
    await regenerateMap(fs);
  } catch {
    // A missing MAP is repairable on the next memory write; do not roll back the reset.
  }

  return { tablesReset: tables.length, memoryFilesDeleted };
}
