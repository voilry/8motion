import {
  corruptionBackupId,
  DatabaseRecoveryError,
  isDatabaseFile,
  recoverCorruptDatabase,
  type DatabaseRecoveryIo,
} from './dbRecovery';

function fakeIo(files: Record<string, Uint8Array>) {
  const store = new Map(Object.entries(files));
  const backups: Record<string, Uint8Array> = {};
  const calls: string[] = [];
  const io: DatabaseRecoveryIo = {
    listDbFiles: () => {
      calls.push('list');
      return [...store.keys()];
    },
    readDbFile: (name) => {
      calls.push(`read:${name}`);
      return store.get(name)!;
    },
    writeBackupFile: (backupId, name, data) => {
      calls.push(`backup:${backupId}:${name}`);
      backups[`${backupId}/${name}`] = data;
    },
    deleteDbFile: (name) => {
      calls.push(`delete:${name}`);
      store.delete(name);
    },
  };
  return { io, store, backups, calls };
}

describe('database corruption recovery', () => {
  it('recognizes the database and its sidecars only', () => {
    expect(isDatabaseFile('8motion.db')).toBe(true);
    expect(isDatabaseFile('8motion.db-wal')).toBe(true);
    expect(isDatabaseFile('8motion.db-shm')).toBe(true);
    expect(isDatabaseFile('8motion.db-journal')).toBe(true);
    expect(isDatabaseFile('8motion.db.bak')).toBe(false);
    expect(isDatabaseFile('other.db')).toBe(false);
  });

  it('backs up every present file and sidecar before deleting anything', () => {
    const now = new Date(2026, 11, 22, 9, 5, 7);
    const data = {
      '8motion.db-wal': new Uint8Array([3]),
      'other.txt': new Uint8Array([9]),
      '8motion.db-shm': new Uint8Array([2]),
      '8motion.db': new Uint8Array([1]),
    };
    const { io, store, backups, calls } = fakeIo(data);
    const result = recoverCorruptDatabase(io, now);

    expect(result.backupId).toBe('20261222-090507');
    expect(result.backedUp).toEqual(['8motion.db', '8motion.db-shm', '8motion.db-wal']);
    expect(result.deleted).toEqual(['8motion.db', '8motion.db-shm', '8motion.db-wal']);
    expect(backups['20261222-090507/8motion.db']).toEqual(new Uint8Array([1]));
    expect(backups['20261222-090507/8motion.db-wal']).toEqual(new Uint8Array([3]));
    expect(backups['20261222-090507/other.txt']).toBeUndefined();
    expect(store.has('other.txt')).toBe(true);

    const lastBackup = Math.max(...calls.map((c, i) => (c.startsWith('backup:') ? i : -1)));
    const firstDelete = calls.findIndex((c) => c.startsWith('delete:'));
    expect(lastBackup).toBeLessThan(firstDelete);
  });

  it('leaves all files untouched when backup fails', () => {
    const { store } = fakeIo({ '8motion.db': new Uint8Array([1]) });
    const io: DatabaseRecoveryIo = {
      listDbFiles: () => [...store.keys()],
      readDbFile: () => {
        throw new Error('read failed');
      },
      writeBackupFile: jest.fn(),
      deleteDbFile: jest.fn(),
    };
    expect(() => recoverCorruptDatabase(io)).toThrow(DatabaseRecoveryError);
    expect(io.deleteDbFile).not.toHaveBeenCalled();
    expect(store.has('8motion.db')).toBe(true);
  });

  it('reports backup stage when the copy cannot be written', () => {
    const io: DatabaseRecoveryIo = {
      listDbFiles: () => ['8motion.db'],
      readDbFile: () => new Uint8Array([1]),
      writeBackupFile: () => {
        throw new Error('no space');
      },
      deleteDbFile: jest.fn(),
    };
    try {
      recoverCorruptDatabase(io, new Date(2026, 0, 2, 3, 4, 5));
    } catch (err) {
      expect(err).toBeInstanceOf(DatabaseRecoveryError);
      expect((err as DatabaseRecoveryError).stage).toBe('backup');
      expect((err as DatabaseRecoveryError).backupId).toBe('20260102-030405');
      expect((err as DatabaseRecoveryError).message).toContain('Nothing was deleted');
    }
    expect(io.deleteDbFile).not.toHaveBeenCalled();
  });

  it('reports delete stage when removal fails after a completed backup', () => {
    const backedUp: string[] = [];
    const io: DatabaseRecoveryIo = {
      listDbFiles: () => ['8motion.db', '8motion.db-wal'],
      readDbFile: () => new Uint8Array([1]),
      writeBackupFile: (_id, name) => {
        backedUp.push(name);
      },
      deleteDbFile: () => {
        throw new Error('locked');
      },
    };
    try {
      recoverCorruptDatabase(io);
      throw new Error('expected failure');
    } catch (err) {
      expect(err).toBeInstanceOf(DatabaseRecoveryError);
      expect((err as DatabaseRecoveryError).stage).toBe('delete');
      expect((err as DatabaseRecoveryError).message).toContain('backed up');
    }
    expect(backedUp).toEqual(['8motion.db', '8motion.db-wal']);
  });

  it('handles an empty database directory', () => {
    const io: DatabaseRecoveryIo = {
      listDbFiles: () => [],
      readDbFile: jest.fn(),
      writeBackupFile: jest.fn(),
      deleteDbFile: jest.fn(),
    };
    expect(recoverCorruptDatabase(io).backedUp).toEqual([]);
    expect(io.readDbFile).not.toHaveBeenCalled();
  });

  it('formats a sortable backup id', () => {
    expect(corruptionBackupId(new Date(2026, 0, 2, 3, 4, 5))).toBe('20260102-030405');
  });
});
