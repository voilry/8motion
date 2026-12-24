/**
 * Corruption recovery (plan.md 18, T11.5): back up the damaged SQLite files
 * and sidecars first, then remove them so the next boot opens a fresh DB.
 *
 * Pure logic with an injected file IO; the Expo adapter lives in
 * dbRecoveryFs.ts so Jest node tests never touch native modules.
 */
export const DB_FILE_NAME = '8motion.db';
const SIDECAR_SUFFIXES = ['-wal', '-shm', '-journal'] as const;

export interface DatabaseRecoveryIo {
  /** Names of files present in the SQLite directory (base + sidecars). */
  listDbFiles(): string[];
  readDbFile(name: string): Uint8Array;
  writeBackupFile(backupId: string, name: string, data: Uint8Array): void;
  deleteDbFile(name: string): void;
}

export interface DatabaseRecoveryResult {
  backupId: string;
  backedUp: string[];
  deleted: string[];
}

export type DatabaseRecoveryStage = 'backup' | 'delete';

export class DatabaseRecoveryError extends Error {
  readonly stage: DatabaseRecoveryStage;
  readonly backupId: string;

  constructor(stage: DatabaseRecoveryStage, backupId: string, message: string) {
    super(message);
    this.name = 'DatabaseRecoveryError';
    this.stage = stage;
    this.backupId = backupId;
  }
}

export function corruptionBackupId(now: Date = new Date()): string {
  const pad = (n: number, width = 2) => String(n).padStart(width, '0');
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
}

export function isDatabaseFile(name: string, dbName: string = DB_FILE_NAME): boolean {
  if (name === dbName) return true;
  return SIDECAR_SUFFIXES.some((suffix) => name === `${dbName}${suffix}`);
}

/**
 * Back up every damaged DB file and sidecar that exists, then delete them.
 * Backups complete before any deletion; a backup failure leaves the files
 * untouched. If deletion fails partway, the backup still exists and the error
 * reports that stage.
 */
export function recoverCorruptDatabase(
  io: DatabaseRecoveryIo,
  now: Date = new Date(),
  dbName: string = DB_FILE_NAME,
): DatabaseRecoveryResult {
  const backupId = corruptionBackupId(now);
  const present = io
    .listDbFiles()
    .filter((name) => isDatabaseFile(name, dbName))
    .sort((a, b) => (a === dbName ? -1 : b === dbName ? 1 : a.localeCompare(b)));

  const backedUp: string[] = [];
  try {
    for (const name of present) {
      const data = io.readDbFile(name);
      io.writeBackupFile(backupId, name, data);
      backedUp.push(name);
    }
  } catch {
    throw new DatabaseRecoveryError(
      'backup',
      backupId,
      'The damaged database could not be backed up. Nothing was deleted.',
    );
  }

  const deleted: string[] = [];
  try {
    for (const name of present) {
      io.deleteDbFile(name);
      deleted.push(name);
    }
  } catch {
    throw new DatabaseRecoveryError(
      'delete',
      backupId,
      'The damaged database was backed up, but its files could not be removed. Try again.',
    );
  }

  return { backupId, backedUp, deleted };
}
