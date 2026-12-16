import { freshTestDb } from '../data/testUtils';
import { LedgerRepo } from '../data/repositories/ledger';
import { InventoryRepo } from '../data/repositories/economy';
import { ProgressRepo } from '../data/repositories/progress';
import { QuestsRepo } from '../data/repositories/quests';
import { PlansRepo } from '../data/repositories/plans';
import { VALID_PLAN } from '../engine/plan/fixtures';
import { compilePlan } from '../engine/plan/compile';
import { BUDGETS, MARKET } from '../engine/constants';
import {
  MarketError,
  listMarketStock,
  purchaseListing,
  rerollableQuests,
  applyInventoryItem,
} from './market';
import { canFireInterrupt, interruptStatus, recordInterruptFired } from './interrupts';
import { xpBoostForDate } from './dayEffects';
import { reconcileOnOpen } from './dayLifecycle';

const DATE = '2026-03-16';
const NOW = new Date(2026, 2, 16, 12, 0, 0).getTime();

function seedPlan(db: ReturnType<typeof freshTestDb>) {
  const plan = { ...VALID_PLAN, forDates: [DATE] };
  const compiled = compilePlan(plan);
  new PlansRepo(db).insertCompiled(plan, compiled);
  return compiled;
}

function gold(db: ReturnType<typeof freshTestDb>, amount: number) {
  new LedgerRepo(db).add({ at: NOW, currency: 'gold', amount, reason: 'test' });
}

function give(db: ReturnType<typeof freshTestDb>, kind: Parameters<InventoryRepo['add']>[0], n = 1) {
  new InventoryRepo(db).add(kind, n);
}

describe('market', () => {
  it('lists the default code-owned catalog with affordability from the ledger', () => {
    const db = freshTestDb();
    const stock = listMarketStock(db, DATE);
    const kinds = stock.map((s) => s.kind);
    expect(kinds).toEqual(
      expect.arrayContaining(['streak_shield', 'quest_reroll', 'rest_pass', 'xp_boost', 'cooldown_lift', 'shard_exchange']),
    );
    expect(stock.every((s) => !s.affordable)).toBe(true);
    gold(db, MARKET.price.quest_reroll);
    const after = listMarketStock(db, DATE);
    expect(after.find((s) => s.kind === 'quest_reroll')!.affordable).toBe(true);
    expect(after.find((s) => s.kind === 'streak_shield')!.affordable).toBe(false);
  });

  it('persists themed plan stock with code-owned prices', () => {
    const db = freshTestDb();
    const plan = { ...VALID_PLAN, forDates: [DATE], marketStock: [{ id: 'a', name: 'Themed Shield', kind: 'streak_shield' as const, blurb: 'Fits the world.' }] };
    new PlansRepo(db).insertCompiled(plan, compilePlan(plan));
    const stock = listMarketStock(db, DATE);
    expect(stock).toHaveLength(1);
    expect(stock[0]!.name).toBe('Themed Shield');
    expect(stock[0]!.price).toBe(MARKET.price.streak_shield);
  });

  it('purchase spends gold, adds stock and rejects when short', () => {
    const db = freshTestDb();
    expect(() => purchaseListing(db, 'stock-streak_shield', DATE, { now: NOW })).toThrow(MarketError);
    gold(db, 500);
    const result = purchaseListing(db, 'stock-streak_shield', DATE, { now: NOW });
    expect(result).toEqual({ inventoryKind: 'streak_shield', owned: 1 });
    expect(new LedgerRepo(db).balance('gold')).toBe(500 - MARKET.price.streak_shield);
    expect(new LedgerRepo(db).balance('gold')).toBe(
      new LedgerRepo(db)
        .list({ currency: 'gold' })
        .reduce((a, e) => a + e.amount, 0),
    );
  });

  it('shard exchange trades gold for one shard via the ledger', () => {
    const db = freshTestDb();
    gold(db, MARKET.shardExchangeGold);
    purchaseListing(db, 'stock-shard-exchange', DATE, { now: NOW });
    expect(new LedgerRepo(db).balance('shards')).toBe(1);
    expect(new LedgerRepo(db).balance('gold')).toBe(0);
  });

  it('streak shield adds a shield the missed-day engine consumes', () => {
    const db = freshTestDb();
    give(db, 'streak_shield');
    applyInventoryItem(db, 'streak_shield', DATE, { now: NOW });
    expect(new InventoryRepo(db).get('streak_shield')).toBe(0);
    expect(new ProgressRepo(db).get().shields).toBe(1);
  });

  it('reroll swaps an offered standalone quest for a gentler one and marks the old rerolled', () => {
    const db = freshTestDb();
    const compiled = seedPlan(db);
    give(db, 'quest_reroll');
    const targets = rerollableQuests(db, DATE);
    expect(targets.map((t) => t.id)).toEqual([compiled.quests.find((q) => q.key === 'quest-setup-1')!.id]);

    const line = applyInventoryItem(db, 'quest_reroll', DATE, {
      now: NOW,
      questId: targets[0]!.id,
    });
    expect(line).toMatch(/^Rerolled into: /);
    expect(new QuestsRepo(db).get(targets[0]!.id)!.state).toBe('rerolled');
    expect(rerollableQuests(db, DATE)).toHaveLength(1);
  });

  it('reroll refuses bosses, dungeon floors and started quests', () => {
    const db = freshTestDb();
    const compiled = seedPlan(db);
    const boss = compiled.quests.find((q) => q.kind === 'boss')!;
    const floor = compiled.quests.find((q) => q.key === 'floor-1')!;
    give(db, 'quest_reroll', 3);
    expect(() => applyInventoryItem(db, 'quest_reroll', DATE, { now: NOW, questId: boss.id })).toThrow(MarketError);
    expect(() => applyInventoryItem(db, 'quest_reroll', DATE, { now: NOW, questId: floor.id })).toThrow(MarketError);
    expect(() => applyInventoryItem(db, 'quest_reroll', DATE, { now: NOW })).toThrow(MarketError);
    // Failed effect leaves the item in the inventory (transaction rolled back).
    expect(new InventoryRepo(db).get('quest_reroll')).toBe(3);
  });

  it('rest pass marks the day as rest and keeps a missed day from counting', () => {
    const db = freshTestDb();
    give(db, 'rest_pass');
    const plan = { ...VALID_PLAN, forDates: [DATE] };
    const compiled = compilePlan(plan);
    new PlansRepo(db).insertCompiled(plan, compiled);
    applyInventoryItem(db, 'rest_pass', DATE, { now: NOW });

    const progress = new ProgressRepo(db);
    progress.patch({ lastOpenedDate: '2026-03-15' });

    // 03-16 (rest pass) and 03-17 lie between lastOpened and 03-18.
    // Only 03-17 is missed; the rest day is exempt.
    const result = reconcileOnOpen(db, new Date(2026, 2, 18, 12, 0, 0));
    expect(result.newlyMissed).toEqual(['2026-03-17']);
  });

  it('rest pass cannot be applied twice to the same day', () => {
    const db = freshTestDb();
    give(db, 'rest_pass', 2);
    applyInventoryItem(db, 'rest_pass', DATE, { now: NOW });
    expect(() => applyInventoryItem(db, 'rest_pass', DATE, { now: NOW })).toThrow(MarketError);
    expect(new InventoryRepo(db).get('rest_pass')).toBe(1);
  });

  it('xp boost multiplies that day’s close once and cannot stack', () => {
    const db = freshTestDb();
    give(db, 'xp_boost', 2);
    applyInventoryItem(db, 'xp_boost', DATE, { now: NOW });
    expect(xpBoostForDate(db, DATE)).toBe(MARKET.xpBoostMultiplier);
    expect(() => applyInventoryItem(db, 'xp_boost', DATE, { now: NOW })).toThrow(MarketError);
  });

  it('cooldown lift clears the cooldown and grants one more interrupt today', () => {
    const db = freshTestDb();
    const now = new Date(2026, 2, 16, 12, 0, 0);
    recordInterruptFired(db, now);
    expect(canFireInterrupt(db, new Date(now.getTime() + 1000))).toBe(false);
    expect(canFireInterrupt(db, new Date(now.getTime() + MARKET.interruptCooldownOnFireMin * 60_000 + 1000))).toBe(true);

    give(db, 'cooldown_lift');
    applyInventoryItem(db, 'cooldown_lift', DATE, { now: now.getTime() });
    expect(canFireInterrupt(db, new Date(now.getTime() + 1000))).toBe(true);

    // Fill today's slots; the lifted extra budget allows one more than the cap.
    recordInterruptFired(db, now);
    const state = interruptStatus(db, now);
    expect(state.extraBudget).toBe(1);
    expect(canFireInterrupt(db, new Date(now.getTime() + 60 * 60_000))).toBe(true);
    let fired = state.firedCount;
    while (fired < BUDGETS.interruptsPerDay + state.extraBudget) {
      recordInterruptFired(db, now);
      fired += 1;
    }
    expect(canFireInterrupt(db, new Date(now.getTime() + 60 * 60_000))).toBe(false);
  });
});
