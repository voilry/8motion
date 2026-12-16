/**
 * Schema migrations. Forward-only, numbered, idempotent. The current
 * version lives in PRAGMA user_version (per agent.md 8.1).
 */

export interface Migration {
  version: number;
  name: string;
  statements: string[];
}

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: 'init',
    statements: [
      // ── bookkeeping ─────────────────────────────────────────────
      `CREATE TABLE meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      )`,
      `CREATE TABLE settings (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      )`,
      // ── progress (single row, id = 1) ───────────────────────────
      `CREATE TABLE progress (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        level INTEGER NOT NULL DEFAULT 1,
        xp_into_level INTEGER NOT NULL DEFAULT 0,
        total_banked_xp INTEGER NOT NULL DEFAULT 0,
        rank TEXT NOT NULL DEFAULT 'E',
        streak INTEGER NOT NULL DEFAULT 0,
        best_streak INTEGER NOT NULL DEFAULT 0,
        last_opened_date TEXT,
        shields INTEGER NOT NULL DEFAULT 0,
        world_phase TEXT NOT NULL DEFAULT 'awakening',
        weeks_since_stat INTEGER NOT NULL DEFAULT 0,
        mode TEXT NOT NULL DEFAULT 'standard',
        persona TEXT NOT NULL DEFAULT 'default',
        mode_locked_until INTEGER,
        plan_length_days INTEGER NOT NULL DEFAULT 1,
        weekly_penalty_ratio REAL NOT NULL DEFAULT 0,
        weekly_penalty_week TEXT,
        rank_dropped_week TEXT,
        key_quests_since_key INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL
      )`,
      `INSERT INTO progress (id, updated_at) VALUES (1, 0)`,
      // ── economy ledger ──────────────────────────────────────────
      `CREATE TABLE ledger (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        at INTEGER NOT NULL,
        currency TEXT NOT NULL CHECK (currency IN ('xp','gold','keys','shards')),
        amount INTEGER NOT NULL,
        reason TEXT NOT NULL,
        ref_type TEXT,
        ref_id TEXT
      )`,
      `CREATE INDEX idx_ledger_at ON ledger(at)`,
      `CREATE INDEX idx_ledger_ref ON ledger(ref_type, ref_id)`,
      // ── days ────────────────────────────────────────────────────
      `CREATE TABLE days (
        id TEXT PRIMARY KEY,
        local_date TEXT NOT NULL UNIQUE,
        plan_id TEXT,
        state TEXT NOT NULL,
        opened_at INTEGER,
        closed_at INTEGER,
        debrief_json TEXT,
        tally_json TEXT,
        days_missed_before INTEGER NOT NULL DEFAULT 0,
        penalties_json TEXT
      )`,
      // ── plans and children ──────────────────────────────────────
      `CREATE TABLE plans (
        id TEXT PRIMARY KEY,
        created_at INTEGER NOT NULL,
        for_dates_json TEXT NOT NULL,
        status TEXT NOT NULL,
        source TEXT NOT NULL,
        model TEXT,
        plan_json TEXT NOT NULL,
        validation_errors_json TEXT,
        tokens_in INTEGER,
        tokens_out INTEGER
      )`,
      `CREATE INDEX idx_plans_status ON plans(status)`,
      `CREATE TABLE dungeons (
        id TEXT PRIMARY KEY,
        plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
        local_key TEXT NOT NULL,
        name TEXT NOT NULL,
        rank TEXT NOT NULL,
        theme TEXT NOT NULL,
        state TEXT NOT NULL DEFAULT 'discovered',
        window_start TEXT NOT NULL,
        window_end TEXT NOT NULL,
        reward_json TEXT,
        failure_json TEXT
      )`,
      `CREATE INDEX idx_dungeons_plan ON dungeons(plan_id)`,
      `CREATE TABLE quests (
        id TEXT PRIMARY KEY,
        plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
        dungeon_id TEXT REFERENCES dungeons(id) ON DELETE CASCADE,
        local_key TEXT NOT NULL,
        floor_index INTEGER,
        is_boss INTEGER NOT NULL DEFAULT 0,
        kind TEXT NOT NULL,
        title TEXT NOT NULL,
        objective TEXT NOT NULL,
        target_json TEXT NOT NULL,
        timer_json TEXT NOT NULL,
        state TEXT NOT NULL,
        reward_json TEXT,
        stakes_json TEXT,
        cue TEXT,
        two_min_version TEXT,
        identity_vote TEXT,
        need_tag TEXT,
        effort_min INTEGER NOT NULL,
        intensity INTEGER NOT NULL,
        category TEXT NOT NULL,
        verification_json TEXT NOT NULL,
        predicted_p REAL NOT NULL,
        lines_json TEXT NOT NULL,
        sealed INTEGER NOT NULL DEFAULT 0,
        condition_json TEXT,
        window_json TEXT,
        started_at INTEGER,
        ended_at INTEGER,
        result_json TEXT
      )`,
      `CREATE INDEX idx_quests_plan ON quests(plan_id)`,
      `CREATE INDEX idx_quests_state ON quests(state)`,
      `CREATE INDEX idx_quests_dungeon ON quests(dungeon_id)`,
      `CREATE TABLE sealed_events (
        id TEXT PRIMARY KEY,
        plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
        type TEXT NOT NULL,
        payload_ref TEXT NOT NULL,
        condition_json TEXT NOT NULL,
        window_start TEXT NOT NULL,
        window_end TEXT NOT NULL,
        max_fires INTEGER NOT NULL DEFAULT 1,
        fire_at INTEGER,
        fired_at INTEGER,
        state TEXT NOT NULL DEFAULT 'sealed'
      )`,
      `CREATE INDEX idx_sealed_state ON sealed_events(state)`,
      `CREATE TABLE question_cards (
        id TEXT PRIMARY KEY,
        plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
        local_key TEXT NOT NULL,
        type TEXT NOT NULL,
        prompt TEXT NOT NULL,
        options_json TEXT,
        target_file TEXT NOT NULL,
        reason TEXT NOT NULL,
        state TEXT NOT NULL DEFAULT 'pending',
        answer_json TEXT,
        answered_at INTEGER
      )`,
      `CREATE INDEX idx_questions_plan ON question_cards(plan_id)`,
      // ── world ───────────────────────────────────────────────────
      `CREATE TABLE stats (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL UNIQUE,
        description TEXT NOT NULL,
        evidence_json TEXT NOT NULL,
        value INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL
      )`,
      `CREATE TABLE stat_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        stat_id TEXT NOT NULL REFERENCES stats(id) ON DELETE CASCADE,
        delta INTEGER NOT NULL,
        source TEXT NOT NULL,
        at INTEGER NOT NULL
      )`,
      `CREATE INDEX idx_stat_events_stat ON stat_events(stat_id, at)`,
      `CREATE TABLE titles (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL UNIQUE,
        description TEXT NOT NULL,
        evidence TEXT NOT NULL,
        earned_at INTEGER NOT NULL
      )`,
      `CREATE TABLE codex_sets (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        theme TEXT NOT NULL,
        size INTEGER NOT NULL,
        state TEXT NOT NULL DEFAULT 'locked',
        completion_reward_json TEXT
      )`,
      `CREATE TABLE codex_items (
        id TEXT PRIMARY KEY,
        set_id TEXT NOT NULL REFERENCES codex_sets(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        rarity TEXT NOT NULL,
        flavor TEXT NOT NULL DEFAULT '',
        hint TEXT,
        hidden INTEGER NOT NULL DEFAULT 0,
        earned_at INTEGER,
        source_json TEXT
      )`,
      `CREATE INDEX idx_codex_items_set ON codex_items(set_id)`,
      `CREATE TABLE inventory (
        item_key TEXT PRIMARY KEY,
        count INTEGER NOT NULL DEFAULT 0 CHECK (count >= 0)
      )`,
      `CREATE TABLE gate_state (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        pulls_total INTEGER NOT NULL DEFAULT 0,
        pity_rare INTEGER NOT NULL DEFAULT 0,
        pity_epic INTEGER NOT NULL DEFAULT 0,
        pity_legendary INTEGER NOT NULL DEFAULT 0,
        banner_json TEXT
      )`,
      `INSERT INTO gate_state (id) VALUES (1)`,
      `CREATE TABLE market_stock (
        id TEXT PRIMARY KEY,
        item_json TEXT NOT NULL,
        price INTEGER NOT NULL,
        currency TEXT NOT NULL,
        valid_until TEXT,
        plan_id TEXT
      )`,
      `CREATE TABLE predictions (
        id TEXT PRIMARY KEY,
        ref_type TEXT NOT NULL,
        ref_id TEXT NOT NULL,
        predicted_p REAL NOT NULL,
        actual REAL,
        error REAL
      )`,
      `CREATE INDEX idx_predictions_ref ON predictions(ref_type, ref_id)`,
      // ── AI + ops ────────────────────────────────────────────────
      `CREATE TABLE decisions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        at INTEGER NOT NULL,
        run_id TEXT,
        text TEXT NOT NULL
      )`,
      `CREATE TABLE ai_runs (
        id TEXT PRIMARY KEY,
        kind TEXT NOT NULL,
        started_at INTEGER NOT NULL,
        finished_at INTEGER,
        model TEXT,
        tokens_in INTEGER NOT NULL DEFAULT 0,
        tokens_out INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL,
        error TEXT
      )`,
      `CREATE INDEX idx_ai_runs_started ON ai_runs(started_at)`,
      `CREATE TABLE usage_digests (
        id TEXT PRIMARY KEY,
        day_id TEXT,
        json TEXT NOT NULL
      )`,
      `CREATE TABLE embeddings (
        id TEXT PRIMARY KEY,
        source_type TEXT NOT NULL,
        source_id TEXT NOT NULL,
        text TEXT NOT NULL,
        model_version TEXT NOT NULL,
        vector BLOB NOT NULL,
        created_at INTEGER NOT NULL
      )`,
      `CREATE INDEX idx_embeddings_source ON embeddings(source_type, source_id)`,
      `CREATE TABLE event_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        at INTEGER NOT NULL,
        type TEXT NOT NULL,
        payload_json TEXT
      )`,
      `CREATE INDEX idx_event_log_at ON event_log(at)`,
    ],
  },
  {
    version: 2,
    name: 'day_scoped_runtime',
    statements: [
      // A two-day plan owns independent runtime rows for each date. Existing
      // one-day installs are backfilled from the plan's first date.
      `ALTER TABLE dungeons ADD COLUMN local_date TEXT`,
      `ALTER TABLE quests ADD COLUMN local_date TEXT`,
      `ALTER TABLE sealed_events ADD COLUMN local_date TEXT`,
      `ALTER TABLE question_cards ADD COLUMN local_date TEXT`,
      `ALTER TABLE question_cards ADD COLUMN min_value REAL`,
      `ALTER TABLE question_cards ADD COLUMN max_value REAL`,
      `UPDATE dungeons SET local_date = (
        SELECT substr(p.for_dates_json, 3, 10) FROM plans p WHERE p.id = dungeons.plan_id
      )`,
      `UPDATE quests SET local_date = (
        SELECT substr(p.for_dates_json, 3, 10) FROM plans p WHERE p.id = quests.plan_id
      )`,
      `UPDATE sealed_events SET local_date = (
        SELECT substr(p.for_dates_json, 3, 10) FROM plans p WHERE p.id = sealed_events.plan_id
      )`,
      `UPDATE question_cards SET local_date = (
        SELECT substr(p.for_dates_json, 3, 10) FROM plans p WHERE p.id = question_cards.plan_id
      )`,
      `CREATE INDEX idx_dungeons_plan_day ON dungeons(plan_id, local_date)`,
      `CREATE INDEX idx_quests_plan_day ON quests(plan_id, local_date)`,
      `CREATE INDEX idx_sealed_plan_day ON sealed_events(plan_id, local_date)`,
      `CREATE INDEX idx_questions_plan_day ON question_cards(plan_id, local_date)`,
    ],
  },
];
