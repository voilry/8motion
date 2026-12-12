/**
 * World repositories: stats, stat events, titles, codex.
 */
import type { SqlDatabase } from '../db/driver';

export interface StatRow {
  id: string;
  name: string;
  description: string;
  evidence_json: string;
  value: number;
  created_at: number;
}

export class StatsRepo {
  constructor(private readonly db: SqlDatabase) {}

  create(input: { id: string; name: string; description: string; evidence: string[] }): void {
    this.db.run(
      'INSERT INTO stats (id, name, description, evidence_json, value, created_at) VALUES (?, ?, ?, ?, 0, ?)',
      [input.id, input.name, input.description, JSON.stringify(input.evidence), Date.now()],
    );
  }

  get(id: string): StatRow | undefined {
    return this.db.first<StatRow>('SELECT * FROM stats WHERE id = ?', [id]);
  }

  list(): StatRow[] {
    return this.db.all<StatRow>('SELECT * FROM stats ORDER BY created_at');
  }

  countCreatedSince(sinceMs: number): number {
    const row = this.db.first<{ n: number }>(
      'SELECT COUNT(*) AS n FROM stats WHERE created_at >= ?',
      [sinceMs],
    );
    return row?.n ?? 0;
  }

  applyEvent(statId: string, delta: number, source: string, at: number = Date.now()): void {
    this.db.run('INSERT INTO stat_events (stat_id, delta, source, at) VALUES (?, ?, ?, ?)', [statId, delta, source, at]);
    this.db.run('UPDATE stats SET value = MAX(0, value + ?) WHERE id = ?', [delta, statId]);
  }

  eventsSince(statId: string, sinceMs: number): Array<{ delta: number; source: string; at: number }> {
    return this.db.all(
      'SELECT delta, source, at FROM stat_events WHERE stat_id = ? AND at >= ? ORDER BY at',
      [statId, sinceMs],
    );
  }

  totalEvidence(): number {
    const row = this.db.first<{ n: number }>('SELECT COUNT(*) AS n FROM stat_events');
    return row?.n ?? 0;
  }
}

export class TitlesRepo {
  constructor(private readonly db: SqlDatabase) {}

  grant(input: { id: string; name: string; description: string; evidence: string }): boolean {
    const existing = this.db.first('SELECT id FROM titles WHERE name = ?', [input.name]);
    if (existing) return false;
    this.db.run('INSERT INTO titles (id, name, description, evidence, earned_at) VALUES (?, ?, ?, ?, ?)', [
      input.id,
      input.name,
      input.description,
      input.evidence,
      Date.now(),
    ]);
    return true;
  }

  list(): Array<{ id: string; name: string; earned_at: number }> {
    return this.db.all('SELECT id, name, earned_at FROM titles ORDER BY earned_at');
  }

  grantedSince(sinceMs: number): number {
    const row = this.db.first<{ n: number }>('SELECT COUNT(*) AS n FROM titles WHERE earned_at >= ?', [sinceMs]);
    return row?.n ?? 0;
  }
}

export interface CodexSetRow {
  id: string;
  name: string;
  theme: string;
  size: number;
  state: 'locked' | 'active' | 'completed';
  completion_reward_json: string | null;
}

export class CodexRepo {
  constructor(private readonly db: SqlDatabase) {}

  createSet(input: { id: string; name: string; theme: string; size: number; state?: 'locked' | 'active' }): void {
    this.db.run('INSERT INTO codex_sets (id, name, theme, size, state) VALUES (?, ?, ?, ?, ?)', [
      input.id,
      input.name,
      input.theme,
      input.size,
      input.state ?? 'active',
    ]);
  }

  addItem(item: {
    id: string;
    setId: string;
    name: string;
    rarity: string;
    flavor: string;
    hint?: string;
    hidden?: boolean;
    sourceJson?: string;
  }): void {
    this.db.run(
      'INSERT INTO codex_items (id, set_id, name, rarity, flavor, hint, hidden, source_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [item.id, item.setId, item.name, item.rarity, item.flavor, item.hint ?? null, item.hidden ? 1 : 0, item.sourceJson ?? null],
    );
  }

  earnItem(itemId: string, at: number = Date.now()): void {
    this.db.run('UPDATE codex_items SET earned_at = ? WHERE id = ?', [at, itemId]);
  }

  sets(): CodexSetRow[] {
    return this.db.all<CodexSetRow>('SELECT * FROM codex_sets ORDER BY state DESC, name');
  }

  items(setId: string): Array<{ id: string; name: string; rarity: string; hidden: number; earned_at: number | null }> {
    return this.db.all(
      'SELECT id, name, rarity, hidden, earned_at FROM codex_items WHERE set_id = ?',
      [setId],
    );
  }

  isSetComplete(setId: string): boolean {
    const row = this.db.first<{ missing: number }>(
      'SELECT COUNT(*) AS missing FROM codex_items WHERE set_id = ? AND earned_at IS NULL',
      [setId],
    );
    return (row?.missing ?? 1) === 0;
  }

  markSetCompleted(setId: string): void {
    this.db.run(`UPDATE codex_sets SET state = 'completed' WHERE id = ?`, [setId]);
  }
}
