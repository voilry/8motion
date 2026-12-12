/**
 * Settings + meta key-value repositories.
 *
 * Hard rule (T3.6): anything that looks like a credential (API keys, tokens,
 * passwords) is refused here — secrets belong in expo-secure-store only.
 */
import type { SqlDatabase } from '../db/driver';

const SECRET_KEY_PATTERN = /(secret|token|password|credential|api[-_]?key|auth[-_]?key|private[-_]?key|access[-_]?key)/i;

export class SecretKeyRejected extends Error {
  constructor(key: string) {
    super(`Refusing to store secret-looking key "${key}" in the settings table. Use the secure store.`);
    this.name = 'SecretKeyRejected';
  }
}

export class SettingsRepo {
  constructor(private readonly db: SqlDatabase) {}

  get<T>(key: string): T | undefined {
    const row = this.db.first<{ value_json: string }>('SELECT value_json FROM settings WHERE key = ?', [key]);
    return row ? (JSON.parse(row.value_json) as T) : undefined;
  }

  set<T>(key: string, value: T): void {
    if (SECRET_KEY_PATTERN.test(key)) throw new SecretKeyRejected(key);
    this.db.run(
      `INSERT INTO settings (key, value_json, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
      [key, JSON.stringify(value), Date.now()],
    );
  }

  delete(key: string): void {
    this.db.run('DELETE FROM settings WHERE key = ?', [key]);
  }

  all(): Array<{ key: string; value: unknown; updatedAt: number }> {
    return this.db
      .all<{ key: string; value_json: string; updated_at: number }>(
        'SELECT key, value_json, updated_at FROM settings ORDER BY key',
      )
      .map((r) => ({ key: r.key, value: JSON.parse(r.value_json), updatedAt: r.updated_at }));
  }
}

/** Opaque key-value for internal bookkeeping (schema version hints, flags). */
export class MetaRepo {
  constructor(private readonly db: SqlDatabase) {}

  get(key: string): string | undefined {
    const row = this.db.first<{ value: string }>('SELECT value FROM meta WHERE key = ?', [key]);
    return row?.value;
  }

  set(key: string, value: string): void {
    this.db.run(
      'INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      [key, value],
    );
  }
}
