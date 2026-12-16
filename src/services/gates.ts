/**
 * Gate pulls (T7.2/T7.3). The engine owns rarity and pity; this service owns
 * the pool and the transaction:
 *
 *   keys out (ledger) → rarity roll → codex item earned, or duplicate →
 *   shards in (ledger) → pity persisted. All or nothing.
 *
 * The pool is the active codex set. Items the set defines but the player
 * already holds are duplicates and convert to shards; when a rarity has no
 * items in the set the roll walks down to the next rarity that does, so a
 * pull is never wasted on an empty slot. Final entries stay earnable through
 * the shard pick (guaranteed, plan.md 9.4 "no pure-luck traps").
 */
import type { SqlDatabase } from '../data/db/driver';
import { withTransaction } from '../data/db/driver';
import { LedgerRepo } from '../data/repositories/ledger';
import { GateRepo } from '../data/repositories/economy';
import { CodexRepo } from '../data/repositories/world';
import { GATES } from '../engine/constants';
import {
  pull as enginePull,
  shardsForDuplicate,
  shopPickCost,
  INITIAL_PITY,
  PULL_COST_KEYS,
  type PityState,
} from '../engine/economy/gates';
import { mulberry32 } from '../engine/rng';
import type { Rarity } from '../engine/types';

export interface GateItemView {
  id: string;
  setId: string;
  name: string;
  rarity: Rarity;
  flavor: string;
  hint: string | null;
  hidden: boolean;
  earned: boolean;
}

export interface GatePullView {
  ok: true;
  item: GateItemView;
  duplicate: boolean;
  shardsAwarded: number;
  rarity: Rarity;
  pityTriggered: 'rare' | 'epic' | 'legendary' | null;
  pity: PityState;
  balances: { keys: number; shards: number };
  /** True when this pull filled the last slot of the active set. */
  setCompleted: boolean;
}

export type GatePullError = 'insufficient_keys' | 'no_active_set' | 'empty_pool';

export class GateError extends Error {
  constructor(public readonly reason: GatePullError) {
    super(reason);
  }
}

interface ItemRow {
  id: string;
  set_id: string;
  name: string;
  rarity: string;
  flavor: string;
  hint: string | null;
  hidden: number;
  earned_at: number | null;
}

const RARITY_ORDER: Rarity[] = ['legendary', 'epic', 'rare', 'common'];

function toView(row: ItemRow): GateItemView {
  return {
    id: row.id,
    setId: row.set_id,
    name: row.name,
    rarity: row.rarity as Rarity,
    flavor: row.flavor,
    hint: row.hint,
    hidden: row.hidden === 1,
    earned: row.earned_at != null,
  };
}

export function activeSet(db: SqlDatabase): { id: string; name: string } | null {
  return (
    db.first<{ id: string; name: string }>(
      `SELECT id, name FROM codex_sets WHERE state = 'active' ORDER BY name LIMIT 1`,
    ) ?? null
  );
}

function poolFor(db: SqlDatabase, setId: string): ItemRow[] {
  return db.all<ItemRow>(
    `SELECT id, set_id, name, rarity, flavor, hint, hidden, earned_at
     FROM codex_items WHERE set_id = ? ORDER BY id`,
    [setId],
  );
}

/** Current pity counters plus the lines the UI always shows (design 15.8). */
export function gateStatus(db: SqlDatabase): {
  keys: number;
  shards: number;
  cost: number;
  pity: PityState;
  pityLine: string;
  poolSize: number | null;
} {
  const gate = new GateRepo(db).get();
  const pity: PityState = {
    pullsTotal: gate.pullsTotal,
    pityRare: gate.pityRare,
    pityEpic: gate.pityEpic,
    pityLegendary: gate.pityLegendary,
  };
  const set = activeSet(db);
  return {
    keys: new LedgerRepo(db).balance('keys'),
    shards: new LedgerRepo(db).balance('shards'),
    cost: PULL_COST_KEYS,
    pity,
    pityLine: pityLineFor(pity),
    poolSize: set ? poolFor(db, set.id).length : null,
  };
}

export function pityLineFor(pity: PityState): string {
  const rareIn = Math.max(1, GATES.pityRareAt - pity.pityRare);
  const epicIn = Math.max(1, GATES.pityEpicAt - pity.pityEpic);
  const legendaryIn = Math.max(1, GATES.pityLegendaryAt - pity.pityLegendary);
  return `Rare or better within ${rareIn} pulls · epic within ${epicIn} · legendary within ${legendaryIn}`;
}

/** The Odds sheet contents, straight from the code-owned constants. */
export function gateOdds(): { rarity: Rarity; chance: number; pityAt: number | null; shards: number }[] {
  return (['common', 'rare', 'epic', 'legendary'] as Rarity[]).map((rarity) => ({
    rarity,
    chance: GATES.odds[rarity],
    pityAt:
      rarity === 'rare'
        ? GATES.pityRareAt
        : rarity === 'epic'
          ? GATES.pityEpicAt
          : rarity === 'legendary'
            ? GATES.pityLegendaryAt
            : null,
    shards: GATES.shardsPerDuplicate[rarity],
  }));
}

/**
 * Pick the item a rarity roll lands on. Unearned items of the rolled rarity
 * first; when only earned ones remain the pull is a duplicate; when the set
 * has none of that rarity the roll steps down to the next stocked rarity.
 */
function chooseItem(pool: ItemRow[], rarity: Rarity, rng: () => number): ItemRow | null {
  for (let i = RARITY_ORDER.indexOf(rarity); i < RARITY_ORDER.length; i += 1) {
    const ofRarity = pool.filter((row) => row.rarity === RARITY_ORDER[i]);
    if (ofRarity.length === 0) continue;
    const unearned = ofRarity.filter((row) => row.earned_at == null);
    const candidates = unearned.length > 0 ? unearned : ofRarity;
    return candidates[Math.floor(rng() * candidates.length)]!;
  }
  return null;
}

function completeSetIfFull(db: SqlDatabase, setId: string, now: number): boolean {
  const codex = new CodexRepo(db);
  const set = db.first<{ state: string }>('SELECT state FROM codex_sets WHERE id = ?', [setId]);
  if (!set || set.state === 'completed') return false;
  if (!codex.isSetComplete(setId)) return false;
  codex.markSetCompleted(setId);
  void now;
  return true;
}

export function pullGate(
  db: SqlDatabase,
  opts: { now?: number; rng?: () => number } = {},
): GatePullView {
  const now = opts.now ?? Date.now();
  const rng = opts.rng ?? mulberry32((now >>> 0) || 1);
  const ledger = new LedgerRepo(db);
  if (ledger.balance('keys') < PULL_COST_KEYS) throw new GateError('insufficient_keys');
  const set = activeSet(db);
  if (!set) throw new GateError('no_active_set');
  const pool = poolFor(db, set.id);
  if (pool.length === 0) throw new GateError('empty_pool');

  const gateRepo = new GateRepo(db);
  const stored = gateRepo.get();
  const result = withTransaction(db, () => {
    const roll = enginePull(rng, {
      pullsTotal: stored.pullsTotal,
      pityRare: stored.pityRare,
      pityEpic: stored.pityEpic,
      pityLegendary: stored.pityLegendary,
    });
    const row = chooseItem(pool, roll.rarity, rng);
    if (!row) throw new GateError('empty_pool');
    const duplicate = row.earned_at != null;
    const shards = duplicate ? shardsForDuplicate(row.rarity as Rarity) : 0;

    ledger.add({
      at: now,
      currency: 'keys',
      amount: -PULL_COST_KEYS,
      reason: 'gate_pull',
      refType: 'gate',
      refId: row.id,
    });
    if (duplicate) {
      ledger.add({
        at: now,
        currency: 'shards',
        amount: shards,
        reason: 'gate_duplicate',
        refType: 'gate',
        refId: row.id,
      });
    } else {
      new CodexRepo(db).earnItem(row.id, now);
    }
    const setCompleted = completeSetIfFull(db, set.id, now);
    gateRepo.save({ ...roll.state, bannerJson: stored.bannerJson });
    return { roll, row, duplicate, shards, setCompleted };
  });

  return {
    ok: true,
    item: toView({ ...result.row, earned_at: result.row.earned_at ?? now }),
    duplicate: result.duplicate,
    shardsAwarded: result.shards,
    rarity: result.roll.rarity,
    pityTriggered: result.roll.pityTriggered,
    pity: result.roll.state,
    balances: { keys: ledger.balance('keys'), shards: ledger.balance('shards') },
    setCompleted: result.setCompleted,
  };
}

export type ShardPickError = 'insufficient_shards' | 'no_active_set' | 'nothing_to_pick';

/** Guaranteed pick (T7.3): spend shards, choose an unearned item, earn it. */
export function shardPick(
  db: SqlDatabase,
  rarity: Exclude<Rarity, 'common'>,
  itemId: string,
  opts: { now?: number } = {},
): { item: GateItemView; shardsLeft: number; setCompleted: boolean } {
  const now = opts.now ?? Date.now();
  const cost = shopPickCost(rarity);
  const ledger = new LedgerRepo(db);
  const set = activeSet(db);
  if (!set) throw new Error('no_active_set');
  const row = db.first<ItemRow>(
    `SELECT id, set_id, name, rarity, flavor, hint, hidden, earned_at
     FROM codex_items WHERE id = ? AND set_id = ?`,
    [itemId, set.id],
  );
  if (!row || row.rarity !== rarity || row.earned_at != null) {
    throw new Error('nothing_to_pick');
  }
  if (ledger.balance('shards') < cost) {
    const err = new Error('insufficient_shards') as Error & { reason: ShardPickError };
    err.reason = 'insufficient_shards';
    throw err;
  }

  const setCompleted = withTransaction(db, () => {
    ledger.add({
      at: now,
      currency: 'shards',
      amount: -cost,
      reason: 'shard_pick',
      refType: 'gate',
      refId: row.id,
    });
    new CodexRepo(db).earnItem(row.id, now);
    return completeSetIfFull(db, set.id, now);
  });

  return {
    item: toView({ ...row, earned_at: now }),
    shardsLeft: ledger.balance('shards'),
    setCompleted,
  };
}

/** Unearned items the shard shop can sell, grouped for the pick sheet. */
export function shardPickCandidates(db: SqlDatabase): GateItemView[] {
  const set = activeSet(db);
  if (!set) return [];
  return poolFor(db, set.id)
    .filter((row) => row.earned_at == null && row.rarity !== 'common')
    .map(toView);
}

export { INITIAL_PITY, PULL_COST_KEYS };
