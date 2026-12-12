/**
 * Economy repositories: inventory, gate state, market stock.
 * Ledger writes (keys spent, etc.) belong to the ledger + transaction layer.
 */
import type { SqlDatabase } from '../db/driver';
import type { InventoryKind } from '../../engine/types';

export class InventoryRepo {
  constructor(private readonly db: SqlDatabase) {}

  get(item: InventoryKind): number {
    const row = this.db.first<{ count: number }>(
      'SELECT count FROM inventory WHERE item_key = ?',
      [item],
    );
    return row?.count ?? 0;
  }

  all(): Array<{ itemKey: InventoryKind; count: number }> {
    return this.db
      .all<{ item_key: InventoryKind; count: number }>('SELECT item_key, count FROM inventory')
      .map((r) => ({ itemKey: r.item_key, count: r.count }));
  }

  add(item: InventoryKind, count: number): void {
    if (count === 0) return;
    this.db.run(
      `INSERT INTO inventory (item_key, count) VALUES (?, ?)
       ON CONFLICT(item_key) DO UPDATE SET count = MAX(0, count + excluded.count)`,
      [item, count],
    );
  }

  /** Spend one unit; throws when unavailable so callers fail before mutating elsewhere. */
  spend(item: InventoryKind, count = 1): void {
    const current = this.get(item);
    if (current < count) {
      throw new Error(`Insufficient ${item}: have ${current}, need ${count}`);
    }
    this.db.run('UPDATE inventory SET count = count - ? WHERE item_key = ?', [count, item]);
  }
}

export interface GateStateRow {
  pullsTotal: number;
  pityRare: number;
  pityEpic: number;
  pityLegendary: number;
  bannerJson: string | null;
}

export class GateRepo {
  constructor(private readonly db: SqlDatabase) {}

  get(): GateStateRow {
    const row = this.db.first<{
      pulls_total: number;
      pity_rare: number;
      pity_epic: number;
      pity_legendary: number;
      banner_json: string | null;
    }>('SELECT * FROM gate_state WHERE id = 1');
    return {
      pullsTotal: row?.pulls_total ?? 0,
      pityRare: row?.pity_rare ?? 0,
      pityEpic: row?.pity_epic ?? 0,
      pityLegendary: row?.pity_legendary ?? 0,
      bannerJson: row?.banner_json ?? null,
    };
  }

  save(state: GateStateRow): void {
    this.db.run(
      `UPDATE gate_state SET pulls_total = ?, pity_rare = ?, pity_epic = ?, pity_legendary = ?, banner_json = ? WHERE id = 1`,
      [state.pullsTotal, state.pityRare, state.pityEpic, state.pityLegendary, state.bannerJson],
    );
  }
}

export interface MarketStockRow {
  id: string;
  itemJson: string;
  price: number;
  currency: string;
  validUntil: string | null;
  planId: string | null;
}

export class MarketRepo {
  constructor(private readonly db: SqlDatabase) {}

  /** Replace the whole stock (plan-time write). */
  replaceAll(items: Array<Omit<MarketStockRow, 'id'> & { id: string }>): void {
    this.db.run('DELETE FROM market_stock');
    for (const item of items) {
      this.db.run(
        'INSERT INTO market_stock (id, item_json, price, currency, valid_until, plan_id) VALUES (?, ?, ?, ?, ?, ?)',
        [item.id, item.itemJson, item.price, item.currency, item.validUntil, item.planId],
      );
    }
  }

  listActive(today: string): MarketStockRow[] {
    return this.db
      .all<{ id: string; item_json: string; price: number; currency: string; valid_until: string | null; plan_id: string | null }>(
        `SELECT * FROM market_stock WHERE valid_until IS NULL OR valid_until >= ? ORDER BY price`,
        [today],
      )
      .map((r) => ({
        id: r.id,
        itemJson: r.item_json,
        price: r.price,
        currency: r.currency,
        validUntil: r.valid_until,
        planId: r.plan_id,
      }));
  }
}
