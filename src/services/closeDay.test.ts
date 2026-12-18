/**
 * Day close tests (agent.md T5.6/T5.8, D-050): the payout happens exactly
 * once, here — never per quest tap. Sealed quests are not part of the tally.
 */
import { freshTestDb } from '../data/testUtils';
import { PlansRepo } from '../data/repositories/plans';
import { QuestsRepo } from '../data/repositories/quests';
import { LedgerRepo } from '../data/repositories/ledger';
import { DaysRepo } from '../data/repositories/days';
import { ProgressRepo } from '../data/repositories/progress';
import { VALID_PLAN } from '../engine/plan/fixtures';
import { compilePlan, type CompiledPlan } from '../engine/plan/compile';
import { startQuest, completeQuest } from './questActions';
import { closeDayFor } from './closeDay';
import { applyInventoryItem } from './market';
import { xpBoostForDate } from './dayEffects';
import { InventoryRepo } from '../data/repositories/economy';
import type { SqlDatabase } from '../data/db/driver';

const DATE = '2026-03-16';
const T0 = new Date(2026, 2, 16, 12, 0, 0).getTime();

function seed(db: SqlDatabase): CompiledPlan {
  const plan = { ...VALID_PLAN, forDates: [DATE] };
  const compiled = compilePlan(plan);
  new PlansRepo(db).insertCompiled(plan, compiled);
  return compiled;
}

function byKey(compiled: CompiledPlan, key: string) {
  const q = compiled.quests.find((x) => x.key === key);
  if (!q) throw new Error(`no quest ${key}`);
  return q;
}

describe('closeDayFor', () => {
  it('pays out once, expires open quests, and keeps sealed quests sealed', () => {
    const db = freshTestDb();
    const compiled = seed(db);
    const setup = byKey(compiled, 'quest-setup-1');
    const floor = byKey(compiled, 'floor-1');

    // Two quests done through the real tap actions — no ledger writes yet.
    expect(startQuest(db, setup.id, T0).ok).toBe(true);
    const first = completeQuest(db, setup.id, T0 + 60_000);
    expect(first.ok).toBe(true);
    expect(startQuest(db, floor.id, T0).ok).toBe(true);
    const second = completeQuest(db, floor.id, T0 + 120_000);
    expect(second.ok).toBe(true);
    // Past the 08:30 deadline: the late outcome falls back to the on_time line
    // when the plan wrote no `late` variant (picker priority order).
    expect(second.late).toBe(true);
    expect(second.line).toBe('Walked before the world opened. Good.');
    expect(new LedgerRepo(db).balance('xp')).toBe(0);

    // The picked reply line is stored on the row, so a reopen shows the same one.
    const stored = new QuestsRepo(db).get(floor.id)!;
    expect(JSON.parse(stored.result_json!)).toEqual({ line: second.line, late: true });

    const result = closeDayFor(db, DATE, { now: T0 + 3600_000 });
    expect(result.alreadyClosed).toBe(false);
    // Clearing a floor before 15:00 fired the fixture's sealed event, so the
    // hidden boss revealed itself and joined the day: 4 visible quests.
    const sealedId = compiled.sealedEvents[0]!.id;
    expect(
      db.first<{ state: string }>(`SELECT state FROM sealed_events WHERE id = ?`, [sealedId])!
        .state,
    ).toBe('fired');
    expect(result.total).toBe(4);
    expect(result.completed).toBe(2);
    expect(result.failed).toBe(2);
    expect(result.xpEarned).toBeGreaterThan(0);
    expect(result.goldEarned).toBeGreaterThan(0);
    expect(result.streak).toBe(1);
    expect(result.insight).toBe('Your best output follows your worst mornings');

    const ledger = new LedgerRepo(db);
    expect(ledger.balance('xp')).toBe(result.xpEarned - result.xpLost);
    expect(ledger.balance('gold')).toBe(result.goldEarned - result.goldLost);
    expect(ledger.balance('keys')).toBe(result.keysEarned);

    expect(new QuestsRepo(db).get(byKey(compiled, 'floor-2').id)!.state).toBe('expired');
    // The revealed boss was never attempted; closing expires it like any floor.
    expect(new QuestsRepo(db).get(byKey(compiled, 'boss-1').id)!.state).toBe('expired');

    const day = new DaysRepo(db).getByDate(DATE)!;
    expect(day.state).toBe('closed');
    expect(day.tally_json).toBe(JSON.stringify({ total: 4, completed: 2, partial: 0, failed: 2 }));

    const progress = new ProgressRepo(db).get();
    expect(progress.level).toBe(result.level);
    expect(progress.streak).toBe(result.streak);
    expect(progress.totalBankedXp).toBe(result.xpEarned - result.xpLost);

    // A second close pays nothing.
    const again = closeDayFor(db, DATE, { now: T0 + 7200_000 });
    expect(again.alreadyClosed).toBe(true);
    expect(again.xpEarned).toBe(0);
    expect(ledger.balance('xp')).toBe(result.xpEarned - result.xpLost);
    expect(ledger.balance('gold')).toBe(result.goldEarned - result.goldLost);
    expect(ledger.balance('keys')).toBe(result.keysEarned);
  });

  it('closes a day with nothing completed without paying out', () => {
    const db = freshTestDb();
    const compiled = seed(db);
    const result = closeDayFor(db, DATE, { now: T0 });
    expect(result.alreadyClosed).toBe(false);
    expect(result.completed).toBe(0);
    expect(result.xpEarned).toBe(0);
    expect(result.goldEarned).toBe(0);
    expect(new LedgerRepo(db).balance('xp')).toBe(0);
    // Nothing cleared → the sealed event never fires → the boss is not tallied.
    expect(new QuestsRepo(db).get(byKey(compiled, 'boss-1').id)!.state).toBe('sealed');
    expect(result.total).toBe(3);
    expect(new DaysRepo(db).getByDate(DATE)!.state).toBe('closed');
  });

  it('closes a day with no plan at all', () => {
    const db = freshTestDb();
    const result = closeDayFor(db, DATE, { now: T0 });
    expect(result.total).toBe(0);
    expect(result.completed).toBe(0);
    expect(result.xpEarned).toBe(0);
    expect(new DaysRepo(db).getByDate(DATE)!.state).toBe('closed');
  });
});

describe('closeDayFor day effects (T7.5)', () => {
  it('a used xp boost lifts the close once and is consumed', () => {
    const plain = freshTestDb();
    const boosted = freshTestDb();
    const plainCompiled = seed(plain);
    const boostedCompiled = seed(boosted);

    const completeSetup = (db: SqlDatabase, compiled: CompiledPlan) => {
      const setup = byKey(compiled, 'quest-setup-1');
      startQuest(db, setup.id, T0);
      completeQuest(db, setup.id, T0 + 60_000);
    };
    completeSetup(plain, plainCompiled);
    completeSetup(boosted, boostedCompiled);

    new InventoryRepo(boosted).add('xp_boost', 1);
    applyInventoryItem(boosted, 'xp_boost', DATE, { now: T0 });

    const deterministic = () => 0.5;
    const base = closeDayFor(plain, DATE, { now: T0 + 3600_000, rng: deterministic });
    const lifted = closeDayFor(boosted, DATE, { now: T0 + 3600_000, rng: deterministic });
    expect(base.completed).toBe(1);
    expect(lifted.completed).toBe(1);
    expect(base.xpEarned).toBeGreaterThan(0);
    expect(lifted.xpEarned / base.xpEarned).toBeCloseTo(1.25, 1);
    expect(xpBoostForDate(boosted, DATE)).toBe(1);
    // A second close is a no-op, so the boost can never pay twice.
    expect(closeDayFor(boosted, DATE, { now: T0 + 3700_000 }).alreadyClosed).toBe(true);
  });
});
