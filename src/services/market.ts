/**
 * Market (T7.5, design 15.10, plan.md 9.5).
 *
 * Code owns prices, effects and limits; the AI may theme stock through the
 * plan's marketStock, which is persisted per plan. When no themed stock
 * exists the code-owned utility catalog is always available, so the shop
 * never depends on an AI run to be honest.
 *
 * Every purchase is one transaction: currency out (ledger) → effect in
 * (inventory or shards). Using an item is also one transaction: inventory
 * out → engine-visible effect. Nothing here can skip a quest for a reward.
 */
import type { SqlDatabase } from '../data/db/driver';
import { withTransaction } from '../data/db/driver';
import { InventoryRepo, MarketRepo, type MarketStockRow } from '../data/repositories/economy';
import { LedgerRepo } from '../data/repositories/ledger';
import { ProgressRepo } from '../data/repositories/progress';
import { QuestsRepo } from '../data/repositories/quests';
import { SettingsRepo } from '../data/repositories/settings';
import { PlansRepo } from '../data/repositories/plans';
import { MARKET } from '../engine/constants';
import { generateFallbackPlan } from '../engine/plan/fallback';
import { deterministicId } from '../engine/rng';
import type { InventoryKind, MarketItemPlan } from '../engine/types';
import { applyOverrideToDate } from './overrides';
import { liftInterruptCooldown } from './interrupts';
import { xpBoostForDate } from './dayEffects';

export interface MarketListing {
  id: string;
  name: string;
  kind: MarketItemPlan['kind'];
  blurb: string | null;
  price: number;
  currency: 'gold' | 'shards';
  owned: number;
  affordable: boolean;
}

const UTILITY_NAMES: Record<InventoryKind, { name: string; blurb: string }> = {
  streak_shield: { name: 'Streak shield', blurb: 'Absorbs one missed day before any cut.' },
  quest_reroll: { name: 'Quest reroll', blurb: 'Swap one offered quest for a gentler one.' },
  rest_pass: { name: 'Rest pass', blurb: 'Today counts as rest. No missed-day penalty.' },
  xp_boost: { name: 'Focus boost', blurb: '+25% xp on today’s completed quests.' },
  cooldown_lift: { name: 'Second wind', blurb: 'Clear the interrupt cooldown; one more today.' },
};

const UTILITIES = Object.keys(UTILITY_NAMES) as InventoryKind[];

/** Default code-owned stock, plus the shard exchange listing. */
function defaultListings(): { id: string; item: MarketItemPlan; price: number; currency: 'gold' | 'shards' }[] {
  return [
    ...UTILITIES.map((kind) => ({
      id: `stock-${kind}`,
      item: { id: `stock-${kind}`, name: UTILITY_NAMES[kind].name, kind, blurb: UTILITY_NAMES[kind].blurb },
      price: MARKET.price[kind],
      currency: 'gold' as const,
    })),
    {
      id: 'stock-shard-exchange',
      item: {
        id: 'stock-shard-exchange',
        name: 'Shard exchange',
        kind: 'shard_exchange' as const,
        blurb: `One shard for ${MARKET.shardExchangeGold} gold.`,
      },
      price: MARKET.shardExchangeGold,
      currency: 'gold' as const,
    },
  ];
}

export function listMarketStock(db: SqlDatabase, today: string): MarketListing[] {
  const ledger = new LedgerRepo(db);
  const inventory = new InventoryRepo(db);
  const persisted = new MarketRepo(db).listActive(today);
  const rows: { id: string; item: MarketItemPlan; price: number; currency: 'gold' | 'shards' }[] =
    persisted.length > 0
      ? persisted.map((row: MarketStockRow) => ({
          id: row.id,
          item: JSON.parse(row.itemJson) as MarketItemPlan,
          price: row.price,
          currency: row.currency === 'shards' ? 'shards' : 'gold',
        }))
      : defaultListings();

  return rows.map((row) => {
    const owned =
      row.item.kind === 'shard_exchange' || row.item.kind === 'access'
        ? 0
        : inventory.get(row.item.kind);
    const balance = ledger.balance(row.currency);
    return {
      id: row.id,
      name: row.item.name,
      kind: row.item.kind,
      blurb: row.item.blurb ?? null,
      price: row.price,
      currency: row.currency,
      owned,
      affordable: balance >= row.price,
    };
  });
}

export class MarketError extends Error {
  constructor(public readonly reason: 'insufficient_funds' | 'not_stocked' | 'no_target' | 'already_active') {
    super(reason);
  }
}

/** Buy a listing. Returns the new inventory count for utility items. */
export function purchaseListing(
  db: SqlDatabase,
  listingId: string,
  today: string,
  opts: { now?: number } = {},
): { inventoryKind: InventoryKind | null; owned: number } {
  const now = opts.now ?? Date.now();
  const listing = listMarketStock(db, today).find((row) => row.id === listingId);
  if (!listing) throw new MarketError('not_stocked');
  const ledger = new LedgerRepo(db);

  return withTransaction(db, () => {
    if (ledger.balance(listing.currency) < listing.price) {
      throw new MarketError('insufficient_funds');
    }
    ledger.add({
      at: now,
      currency: listing.currency,
      amount: -listing.price,
      reason: 'market_purchase',
      refType: 'purchase',
      refId: listing.id,
    });
    if (listing.kind === 'shard_exchange') {
      ledger.add({
        at: now,
        currency: 'shards',
        amount: 1,
        reason: 'shard_exchange',
        refType: 'purchase',
        refId: listing.id,
      });
      return { inventoryKind: null, owned: 0 };
    }
    if (listing.kind === 'access') {
      // Access unlocks are plan-driven; the default catalog never sells them.
      throw new MarketError('not_stocked');
    }
    const kind = listing.kind as InventoryKind;
    new InventoryRepo(db).add(kind, 1);
    return { inventoryKind: kind, owned: new InventoryRepo(db).get(kind) };
  });
}

// ---------------------------------------------------------------------------
// Inventory effects
// ---------------------------------------------------------------------------

const REST_DAYS_KEY = 'rest_days';

export function restDays(db: SqlDatabase): string[] {
  return new SettingsRepo(db).get<string[]>(REST_DAYS_KEY) ?? [];
}

export function isRestDay(db: SqlDatabase, date: string): boolean {
  return restDays(db).includes(date);
}

function shieldEffect(db: SqlDatabase): string {
  const progress = new ProgressRepo(db);
  progress.patch({ shields: progress.get().shields + 1 });
  return 'One missed day will be absorbed.';
}

function restPassEffect(db: SqlDatabase, date: string): string {
  const settings = new SettingsRepo(db);
  const dates = restDays(db);
  if (dates.includes(date)) throw new MarketError('already_active');
  settings.set(REST_DAYS_KEY, [...dates, date]);
  applyOverrideToDate(db, date);
  return 'Today counts as rest. No missed-day penalty.';
}

function xpBoostEffect(db: SqlDatabase, date: string): string {
  if (xpBoostForDate(db, date) !== 1) throw new MarketError('already_active');
  const settings = new SettingsRepo(db);
  const all = settings.get<Record<string, number>>('xp_boosts') ?? {};
  settings.set('xp_boosts', { ...all, [date]: MARKET.xpBoostMultiplier });
  return `+${Math.round((MARKET.xpBoostMultiplier - 1) * 100)}% xp on today’s completed quests.`;
}

/**
 * Reroll: replace one offered, standalone, non-boss quest with a gentle
 * fallback quest of no greater effort. The old quest is marked rerolled
 * (never completed) so no reward can be farmed through it.
 */
function rerollEffect(db: SqlDatabase, date: string, questId: string | undefined, now: number): string {
  if (!questId) throw new MarketError('no_target');
  const quests = new QuestsRepo(db);
  const original = quests.get(questId);
  if (
    !original ||
    original.local_date !== date ||
    original.state !== 'offered' ||
    original.is_boss === 1 ||
    original.dungeon_id != null
  ) {
    throw new MarketError('no_target');
  }
  const plan = new PlansRepo(db).activeForDate(date);
  if (!plan) throw new MarketError('no_target');

  const progress = new ProgressRepo(db).get();
  const fallback = generateFallbackPlan(null, {
    forDates: [date],
    now,
    seed: `reroll-${questId}-${now}`,
    mode: progress.mode,
    persona: progress.persona,
  });
  const candidates = fallback.quests
    .filter((q) => q.day === date || q.day == null)
    .sort((a, b) => a.effortMin - b.effortMin);
  const replacement =
    candidates.find((q) => q.effortMin <= original.effort_min && q.title !== original.title) ??
    candidates[0];
  if (!replacement) throw new MarketError('no_target');

  const newId = deterministicId('quest', questId, 'reroll', String(now));
  db.run(
    `INSERT INTO quests (
       id, plan_id, dungeon_id, local_key, local_date, floor_index, is_boss,
       kind, title, objective, target_json, timer_json, state, reward_json,
       stakes_json, cue, two_min_version, identity_vote, need_tag, effort_min,
       intensity, category, verification_json, predicted_p, lines_json, sealed,
       condition_json, window_json, started_at, ended_at, result_json
     ) VALUES (?, ?, NULL, ?, ?, NULL, 0, ?, ?, ?, ?, ?, 'offered', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, NULL, NULL, NULL, NULL)`,
    [
      newId,
      original.plan_id,
      `${original.local_key}-reroll-${now}`,
      date,
      replacement.kind,
      replacement.title,
      replacement.objective,
      JSON.stringify(replacement.target),
      JSON.stringify(replacement.timer),
      JSON.stringify({ difficulty: replacement.difficulty, rewardMultiplier: replacement.rewardMultiplier }),
      JSON.stringify(replacement.stakes),
      replacement.cue,
      replacement.twoMinVersion,
      replacement.identityVote,
      replacement.needTag,
      replacement.effortMin,
      replacement.intensity,
      replacement.category,
      JSON.stringify(replacement.verification),
      replacement.predictedP,
      JSON.stringify(replacement.lines),
    ],
  );
  quests.setState(questId, 'rerolled', { endedAt: now });
  return `Rerolled into: ${replacement.title}.`;
}

/** Quests a reroll could target right now (for the picker sheet). */
export function rerollableQuests(db: SqlDatabase, date: string): { id: string; title: string }[] {
  return db
    .all<{ id: string; title: string }>(
      `SELECT id, title FROM quests
       WHERE local_date = ? AND state = 'offered' AND is_boss = 0 AND dungeon_id IS NULL
       ORDER BY title`,
      [date],
    );
}

/**
 * Use one inventory item. The spend and the effect commit together; a failed
 * effect leaves the item in the inventory.
 */
export function applyInventoryItem(
  db: SqlDatabase,
  kind: InventoryKind,
  date: string,
  opts: { now?: number; questId?: string } = {},
): string {
  const now = opts.now ?? Date.now();
  return withTransaction(db, () => {
    new InventoryRepo(db).spend(kind, 1);
    switch (kind) {
      case 'streak_shield':
        return shieldEffect(db);
      case 'rest_pass':
        return restPassEffect(db, date);
      case 'xp_boost':
        return xpBoostEffect(db, date);
      case 'cooldown_lift':
        liftInterruptCooldown(db, new Date(now));
        return 'Interrupt cooldown cleared. One more interrupt today.';
      case 'quest_reroll':
        return rerollEffect(db, date, opts.questId, now);
    }
  });
}
