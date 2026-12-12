/**
 * Memory tree creation and core-file integrity.
 *
 * core/ is owned by the app, not the user and not the AI: on every boot the
 * installed copies are compared against the bundled seed by hash, and any
 * missing or tampered file is restored. Extra files inside core/ are removed,
 * because core/ is the frozen prefix every run pays for and trusts.
 */
import type { MemoryFs } from './fs';
import { sha256Hex } from './sha256';
import { MEMORY_SEED } from './seed.generated';

/** Folders created on first boot. MAP.md itself is generated (T3.8). */
export const MEMORY_DIRS = [
  'core',
  'core/personas',
  'user',
  'world',
  'quests',
  'ops',
  'scratch',
  'archive',
] as const;

export async function ensureMemoryTree(fs: MemoryFs): Promise<void> {
  for (const dir of MEMORY_DIRS) {
    await fs.mkdirp(dir);
  }
}

export interface CoreSeedReport {
  /** Seed files that were (re)written because missing or hash-mismatched. */
  restored: string[];
  /** Seed files whose installed copy already matches. */
  ok: string[];
  /** Non-seed files found inside core/ and deleted. */
  removed: string[];
}

export async function seedCoreMemory(fs: MemoryFs): Promise<CoreSeedReport> {
  const report: CoreSeedReport = { restored: [], ok: [], removed: [] };
  await ensureMemoryTree(fs);

  for (const entry of MEMORY_SEED) {
    let needsWrite = true;
    try {
      const existing = await fs.read(entry.path);
      needsWrite = sha256Hex(existing) !== entry.sha256;
    } catch {
      needsWrite = true;
    }
    if (needsWrite) {
      await fs.write(entry.path, entry.content);
      report.restored.push(entry.path);
    } else {
      report.ok.push(entry.path);
    }
  }

  // Remove anything in core/ that the seed does not own.
  const seedPaths = new Set(MEMORY_SEED.map((f) => f.path));
  const installed = await fs.listRecursive('core');
  for (const path of installed) {
    if (!seedPaths.has(path)) {
      await fs.remove(path);
      report.removed.push(path);
    }
  }
  return report;
}

export interface CoreIntegrity {
  ok: boolean;
  missing: string[];
  tampered: string[];
  extra: string[];
}

/** Non-writing check, for diagnostics and the health screen. */
export async function verifyCoreIntegrity(fs: MemoryFs): Promise<CoreIntegrity> {
  const integrity: CoreIntegrity = { ok: true, missing: [], tampered: [], extra: [] };
  for (const entry of MEMORY_SEED) {
    try {
      const content = await fs.read(entry.path);
      if (sha256Hex(content) !== entry.sha256) integrity.tampered.push(entry.path);
    } catch {
      integrity.missing.push(entry.path);
    }
  }
  const seedPaths = new Set(MEMORY_SEED.map((f) => f.path));
  for (const path of await fs.listRecursive('core')) {
    if (!seedPaths.has(path)) integrity.extra.push(path);
  }
  integrity.ok =
    integrity.missing.length === 0 &&
    integrity.tampered.length === 0 &&
    integrity.extra.length === 0;
  return integrity;
}
