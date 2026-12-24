import { createNodeSqliteDatabase } from './nodeSqlite';
import type { SqlDatabase } from './driver';
import {
  DatabaseCorruptionError,
  isDatabaseCorruptionError,
  looksLikeCorruptionError,
  initializeDatabase,
  verifyDatabaseIntegrity,
} from './integrity';

function fakeDb(overrides: Partial<SqlDatabase> = {}): SqlDatabase {
  return {
    exec: jest.fn(),
    run: jest.fn(() => ({ changes: 0, lastInsertRowId: 0 })),
    all: jest.fn(() => [{ quick_check: 'ok' }]),
    first: jest.fn(),
    close: jest.fn(),
    ...overrides,
  } as SqlDatabase;
}

describe('database integrity', () => {
  it('accepts a quick_check that returns ok', () => {
    const db = fakeDb();
    expect(() => verifyDatabaseIntegrity(db)).not.toThrow();
    expect(db.all).toHaveBeenCalledWith('PRAGMA quick_check');
  });

  it('reports non-ok quick_check rows as DatabaseCorruptionError', () => {
    const db = fakeDb({
      all: (() => [{ quick_check: 'ok' }, { quick_check: 'row 5 missing' }]) as SqlDatabase['all'],
    });
    expect(() => verifyDatabaseIntegrity(db)).toThrow(DatabaseCorruptionError);
    try {
      verifyDatabaseIntegrity(db);
    } catch (err) {
      expect(err).toBeInstanceOf(DatabaseCorruptionError);
      expect((err as DatabaseCorruptionError).detail).toContain('row 5 missing');
      expect(isDatabaseCorruptionError(err)).toBe(true);
    }
  });

  it('wraps a throwing quick_check as corruption', () => {
    const db = fakeDb({
      all: (() => {
        throw new Error('database disk image is malformed');
      }) as SqlDatabase['all'],
    });
    expect(() => verifyDatabaseIntegrity(db)).toThrow(DatabaseCorruptionError);
  });

  it('classifies only corruption-shaped open errors', () => {
    expect(looksLikeCorruptionError(new Error('file is not a database'))).toBe(true);
    expect(looksLikeCorruptionError(new Error('database disk image is malformed'))).toBe(true);
    expect(looksLikeCorruptionError(new Error('disk I/O error'))).toBe(false);
    expect(looksLikeCorruptionError('permission denied')).toBe(false);
  });

  it('initializes a healthy database once through the opener', () => {
    const open = jest.fn(() => createNodeSqliteDatabase(':memory:'));
    const db = initializeDatabase(open);
    expect(open).toHaveBeenCalledTimes(1);
    expect(db.all<{ name: string }>('SELECT name FROM sqlite_master').length).toBeGreaterThan(0);
    db.close();
  });

  it('closes a failed handle and wraps corruption-shaped open errors', () => {
    const handle = fakeDb({
      all: (() => {
        throw new Error('malformed');
      }) as SqlDatabase['all'],
    });
    expect(() => initializeDatabase(() => handle)).toThrow(DatabaseCorruptionError);
    expect(handle.close).toHaveBeenCalled();
  });

  it('rethrows ordinary open errors without mislabeling corruption', () => {
    const handle = fakeDb({
      all: (() => {
        throw new Error('disk I/O error');
      }) as SqlDatabase['all'],
    });
    expect(() => initializeDatabase(() => handle)).toThrow('disk I/O error');
    expect(handle.close).toHaveBeenCalled();
  });

  it('wraps an open throw that reads like corruption', () => {
    expect(() =>
      initializeDatabase(() => {
        throw new Error('file is not a database');
      }),
    ).toThrow(DatabaseCorruptionError);
  });
});
