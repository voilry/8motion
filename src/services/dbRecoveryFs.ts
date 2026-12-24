/**
 * Expo-backed IO for database corruption recovery. Kept separate from the
 * pure recovery logic so unit tests can run without native modules.
 */
import { Directory, File, Paths } from 'expo-file-system';
import { defaultDatabaseDirectory } from 'expo-sqlite';

import type { DatabaseRecoveryIo } from './dbRecovery';

export const DB_BACKUP_DIR_NAME = 'db-backups';

export function createExpoDatabaseRecoveryIo(): DatabaseRecoveryIo {
  const sqliteDir = new Directory(defaultDatabaseDirectory);
  const backupRoot = new Directory(Paths.document, DB_BACKUP_DIR_NAME);

  return {
    listDbFiles() {
      if (!sqliteDir.exists) return [];
      return sqliteDir
        .list()
        .filter((entry): entry is File => entry instanceof File)
        .map((file) => file.name);
    },
    readDbFile(name) {
      const file = new File(sqliteDir, name);
      return file.bytesSync();
    },
    writeBackupFile(backupId, name, data) {
      if (!backupRoot.exists) backupRoot.create({ intermediates: true });
      const dir = new Directory(backupRoot, backupId);
      if (!dir.exists) dir.create({ intermediates: true });
      const out = new File(dir, name);
      if (out.exists) out.delete();
      out.create({ intermediates: true, overwrite: true });
      out.writeSync(data);
    },
    deleteDbFile(name) {
      const file = new File(sqliteDir, name);
      if (file.exists) file.delete();
    },
  };
}
