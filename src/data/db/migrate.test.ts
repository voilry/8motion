import { createNodeSqliteDatabase } from './nodeSqlite';
import { applyPragmas, withTransaction } from './driver';
import { migrate, SCHEMA_VERSION } from './migrate';
import { MIGRATIONS } from './migrations';

const EXPECTED_TABLES = [
  'meta',
  'settings',
  'progress',
  'ledger',
  'days',
  'plans',
  'dungeons',
  'quests',
  'sealed_events',
  'question_cards',
  'stats',
  'stat_events',
  'titles',
  'codex_sets',
  'codex_items',
  'inventory',
  'gate_state',
  'market_stock',
  'predictions',
  'decisions',
  'ai_runs',
  'usage_digests',
  'embeddings',
  'event_log',
];

const freshDb = () => {
  const db = createNodeSqliteDatabase(':memory:');
  applyPragmas(db);
  return db;
};

describe('migrate', () => {
  it('creates every table from the spec', () => {
    const db = freshDb();
    migrate(db);
    const rows = db.all<{ name: string }>(`SELECT name FROM sqlite_master WHERE type = 'table'`);
    const names = new Set(rows.map((r) => r.name));
    for (const table of EXPECTED_TABLES) {
      expect(names).toContain(table);
    }
    db.close();
  });

  it('seeds the singleton progress and gate_state rows', () => {
    const db = freshDb();
    migrate(db);
    expect(db.first('SELECT id, level FROM progress')).toEqual({ id: 1, level: 1 });
    expect(db.first('SELECT id, pulls_total FROM gate_state')).toEqual({ id: 1, pulls_total: 0 });
    db.close();
  });

  it('is idempotent — second run applies nothing', () => {
    const db = freshDb();
    const first = migrate(db);
    const second = migrate(db);
    expect(first.applied.length).toBeGreaterThan(0);
    expect(second.applied).toEqual([]);
    expect(second.from).toBe(SCHEMA_VERSION);
    db.close();
  });

  it('sets user_version to the latest migration', () => {
    const db = freshDb();
    migrate(db);
    const row = db.first<{ user_version: number }>('PRAGMA user_version');
    expect(row?.user_version).toBe(SCHEMA_VERSION);
    db.close();
  });

  it('rolls back a failed migration leaving no partial schema', () => {
    const db = freshDb();
    expect(() =>
      withTransaction(db, () => {
        db.exec('CREATE TABLE temp_canary (id INTEGER)');
        db.exec('CREATE TABLE broken syntax !!!');
      }),
    ).toThrow();
    // temp_canary must NOT exist after rollback
    const row = db.first(`SELECT name FROM sqlite_master WHERE name = 'temp_canary'`);
    expect(row).toBeUndefined();
    db.close();
  });

  it('backfills existing runtime rows when adding plan-day scope', () => {
    const db = freshDb();
    const initial = MIGRATIONS.find((m) => m.version === 1)!;
    withTransaction(db, () => {
      for (const statement of initial.statements) db.exec(statement);
      db.exec('PRAGMA user_version = 1');
    });
    db.run(
      `INSERT INTO plans (id, created_at, for_dates_json, status, source, plan_json)
       VALUES ('old-plan', 1, '["2026-03-16"]', 'active', 'mock', '{}')`,
    );
    db.run(
      `INSERT INTO question_cards (id, plan_id, local_key, type, prompt, target_file, reason)
       VALUES ('old-question', 'old-plan', 'q', 'text', 'Prompt', 'user/patterns.md', 'learning')`,
    );

    expect(migrate(db).applied).toEqual(['2_day_scoped_runtime']);
    expect(
      db.first<{ local_date: string }>(
        "SELECT local_date FROM question_cards WHERE id = 'old-question'",
      ),
    ).toEqual({ local_date: '2026-03-16' });
    db.close();
  });

  it('enforces foreign keys', () => {
    const db = freshDb();
    migrate(db);
    expect(() =>
      db.run(`INSERT INTO quests (id, plan_id, local_key, kind, title, objective, target_json, timer_json, state, effort_min, intensity, category, verification_json, predicted_p, lines_json)
              VALUES ('q1', 'missing-plan', 'k', 'normal', 't', 'o', '{}', '{}', 'offered', 10, 1, 'cat', '{}', 0.5, '{}')`),
    ).toThrow();
    db.close();
  });
});
