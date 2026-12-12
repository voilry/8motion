/**
 * Ledger — the single source of truth for wallet balances (T3.5).
 * Balances are SUM(ledger); nothing else is authoritative.
 */
import type { SqlDatabase } from '../db/driver';

export type Currency = 'xp' | 'gold' | 'keys' | 'shards';

export interface LedgerInsert {
  at: number;
  currency: Currency;
  amount: number;
  reason: string;
  refType?: 'quest' | 'penalty' | 'purchase' | 'gate' | 'adjustment' | 'reward' | string;
  refId?: string;
}

export interface LedgerRow extends LedgerInsert {
  id: number;
}

export class LedgerRepo {
  constructor(private readonly db: SqlDatabase) {}

  add(entry: LedgerInsert): number {
    const result = this.db.run(
      'INSERT INTO ledger (at, currency, amount, reason, ref_type, ref_id) VALUES (?, ?, ?, ?, ?, ?)',
      [entry.at, entry.currency, entry.amount, entry.reason, entry.refType ?? null, entry.refId ?? null],
    );
    return result.lastInsertRowId;
  }

  addMany(entries: LedgerInsert[]): void {
    for (const e of entries) this.add(e);
  }

  balance(currency: Currency): number {
    const row = this.db.first<{ total: number | null }>(
      'SELECT COALESCE(SUM(amount), 0) AS total FROM ledger WHERE currency = ?',
      [currency],
    );
    return row?.total ?? 0;
  }

  balances(): Record<Currency, number> {
    const rows = this.db.all<{ currency: Currency; total: number | null }>(
      'SELECT currency, COALESCE(SUM(amount), 0) AS total FROM ledger GROUP BY currency',
    );
    const out: Record<Currency, number> = { xp: 0, gold: 0, keys: 0, shards: 0 };
    for (const r of rows) out[r.currency] = r.total ?? 0;
    return out;
  }

  list(options: { currency?: Currency; since?: number; until?: number; limit?: number } = {}): LedgerRow[] {
    const where: string[] = [];
    const params: (string | number)[] = [];
    if (options.currency) { where.push('currency = ?'); params.push(options.currency); }
    if (options.since) { where.push('at >= ?'); params.push(options.since); }
    if (options.until) { where.push('at < ?'); params.push(options.until); }
    const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const limit = options.limit ? `LIMIT ${Math.floor(options.limit)}` : '';
    return this.db.all<{
      id: number; at: number; currency: Currency; amount: number; reason: string; ref_type: string | null; ref_id: string | null;
    }>(`SELECT * FROM ledger ${clause} ORDER BY id ${limit}`, params).map((r) => ({
      id: r.id,
      at: r.at,
      currency: r.currency,
      amount: r.amount,
      reason: r.reason,
      refType: r.ref_type ?? undefined,
      refId: r.ref_id ?? undefined,
    }));
  }
}
