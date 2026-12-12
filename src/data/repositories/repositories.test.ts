import { freshTestDb } from '../testUtils';
import { SettingsRepo, SecretKeyRejected } from './settings';
import { ProgressRepo } from './progress';
import { LedgerRepo } from './ledger';
import { DaysRepo } from './days';
import { PlansRepo } from './plans';
import { QuestsRepo } from './quests';
import { StatsRepo, TitlesRepo, CodexRepo } from './world';
import { InventoryRepo, GateRepo } from './economy';
import { VALID_PLAN } from '../../engine/plan/fixtures';
import { compilePlan } from '../../engine/plan/compile';
import { closeDayTransaction, applyMissedDaysTransaction, gatePullTransaction } from '../transactions';

const compiled = compilePlan(VALID_PLAN);

describe('settings', () => {
  it('round-trips JSON values', () => {
    const db = freshTestDb();
    const repo = new SettingsRepo(db);
    repo.set('mode', 'hard');
    repo.set('quiet_hours', { start: '22:00', end: '06:30' });
    expect(repo.get('mode')).toBe('hard');
    expect(repo.get('quiet_hours')).toEqual({ start: '22:00', end: '06:30' });
  });

  it('refuses secret-looking keys', () => {
    const db = freshTestDb();
    const repo = new SettingsRepo(db);
    expect(() => repo.set('ai_api_key', 'sk-123')).toThrow(SecretKeyRejected);
    expect(() => repo.set('someToken', 'x')).toThrow(SecretKeyRejected);
    expect(() => repo.set('authKey', 'x')).toThrow(SecretKeyRejected);
    expect(repo.get('ai_api_key')).toBeUndefined();
  });
});

describe('progress', () => {
  it('seeds the singleton row and patches it', () => {
    const db = freshTestDb();
    const repo = new ProgressRepo(db);
    const initial = repo.get();
    expect(initial.level).toBe(1);
    repo.patch({ level: 4, xpIntoLevel: 120, streak: 9 });
    expect(repo.get().level).toBe(4);
    expect(repo.get().streak).toBe(9);
  });
});

describe('ledger', () => {
  it('balance is always the sum of entries', () => {
    const db = freshTestDb();
    const ledger = new LedgerRepo(db);
    ledger.add({ at: 1, currency: 'xp', amount: 100, reason: 'quest_reward' });
    ledger.add({ at: 2, currency: 'xp', amount: 50, reason: 'quest_reward' });
    ledger.add({ at: 3, currency: 'xp', amount: -30, reason: 'missed_day_penalty', refType: 'penalty' });
    ledger.add({ at: 4, currency: 'gold', amount: 40, reason: 'quest_reward' });
    ledger.add({ at: 5, currency: 'keys', amount: 1, reason: 'quest_reward' });
    expect(ledger.balance('xp')).toBe(120);
    expect(ledger.balance('gold')).toBe(40);
    expect(ledger.balances()).toEqual({ xp: 120, gold: 40, keys: 1, shards: 0 });
    const raw = db.first<{ total: number }>("SELECT COALESCE(SUM(amount),0) AS total FROM ledger WHERE currency='xp'");
    expect(ledger.balance('xp')).toBe(raw?.total);
  });
});

describe('days', () => {
  it('ensure is idempotent; opened/closed lifecycle works', () => {
    const db = freshTestDb();
    const days = new DaysRepo(db);
    days.ensure('2026-03-01');
    days.ensure('2026-03-01');
    expect(days.getByDate('2026-03-01')?.state).toBe('planned');
    days.markOpened('2026-03-01', 1000);
    expect(days.getByDate('2026-03-01')?.state).toBe('active');
    expect(days.getByDate('2026-03-01')?.opened_at).toBe(1000);
    expect(days.lastOpenedDate()).toBe('2026-03-01');
    days.markClosed('2026-03-01', { state: 'closed', closedAt: 5000 });
    expect(days.getByDate('2026-03-01')?.state).toBe('closed');
  });

  it('markMissed creates stub rows', () => {
    const db = freshTestDb();
    const days = new DaysRepo(db);
    days.markMissed(['2026-03-01', '2026-03-02']);
    expect(days.getByDate('2026-03-01')?.state).toBe('missed');
    expect(days.getByDate('2026-03-02')?.state).toBe('missed');
  });
});

describe('plans repository', () => {
  it('inserts a compiled plan atomically and idempotently', () => {
    const db = freshTestDb();
    const plans = new PlansRepo(db);
    plans.insertCompiled(VALID_PLAN, compiled);
    plans.insertCompiled(VALID_PLAN, compiled); // must not duplicate

    const questCount = db.first<{ n: number }>('SELECT COUNT(*) AS n FROM quests');
    expect(questCount?.n).toBe(compiled.quests.length);

    const plan = plans.get(VALID_PLAN.planId);
    expect(plan?.status).toBe('active');
    expect(plans.activeForDate('2026-03-16')?.id).toBe(VALID_PLAN.planId);
  });

  it('expires open quests', () => {
    const db = freshTestDb();
    const plans = new PlansRepo(db);
    const quests = new QuestsRepo(db);
    plans.insertCompiled(VALID_PLAN, compiled);
    const changed = quests.expireOpen(VALID_PLAN.planId);
    expect(changed).toBeGreaterThan(0);
    expect(quests.listOpenByPlan(VALID_PLAN.planId)).toHaveLength(0);
  });
});

describe('world repositories', () => {
  it('stats accumulate events', () => {
    const db = freshTestDb();
    const stats = new StatsRepo(db);
    stats.create({ id: 's1', name: 'Breathwork', description: 'breath', evidence: ['quest history'] });
    stats.applyEvent('s1', 1, 'quest');
    stats.applyEvent('s1', 2, 'boss');
    stats.applyEvent('s1', -1, 'penalty');
    expect(stats.get('s1')?.value).toBe(2);
    expect(stats.eventsSince('s1', 0)).toHaveLength(3);
  });

  it('titles are unique by name', () => {
    const db = freshTestDb();
    const titles = new TitlesRepo(db);
    expect(titles.grant({ id: 't1', name: 'Dawn Runner', description: 'd', evidence: 'e' })).toBe(true);
    expect(titles.grant({ id: 't2', name: 'Dawn Runner', description: 'd', evidence: 'e' })).toBe(false);
  });

  it('codex set completion is detected', () => {
    const db = freshTestDb();
    const codex = new CodexRepo(db);
    codex.createSet({ id: 'set1', name: 'Dawn Mile', theme: 'dawn', size: 2 });
    codex.addItem({ id: 'i1', setId: 'set1', name: 'Anklet', rarity: 'common', flavor: 'f' });
    codex.addItem({ id: 'i2', setId: 'set1', name: 'Charm', rarity: 'rare', flavor: 'f' });
    expect(codex.isSetComplete('set1')).toBe(false);
    codex.earnItem('i1');
    expect(codex.isSetComplete('set1')).toBe(false);
    codex.earnItem('i2');
    expect(codex.isSetComplete('set1')).toBe(true);
  });
});

describe('economy repositories', () => {
  it('inventory spend enforces availability', () => {
    const db = freshTestDb();
    const inv = new InventoryRepo(db);
    expect(() => inv.spend('streak_shield')).toThrow();
    inv.add('streak_shield', 2);
    inv.spend('streak_shield');
    expect(inv.get('streak_shield')).toBe(1);
  });

  it('gate state round-trips', () => {
    const db = freshTestDb();
    const gate = new GateRepo(db);
    expect(gate.get().pullsTotal).toBe(0);
    gate.save({ pullsTotal: 9, pityRare: 9, pityEpic: 9, pityLegendary: 9, bannerJson: null });
    expect(gate.get().pityLegendary).toBe(9);
  });
});

describe('transactions', () => {
  it('closeDayTransaction writes day, ledger, progress and expires quests atomically', () => {
    const db = freshTestDb();
    const plans = new PlansRepo(db);
    plans.insertCompiled(VALID_PLAN, compiled);
    const days = new DaysRepo(db);
    days.markOpened('2026-03-16', 1000);

    closeDayTransaction(db, {
      localDate: '2026-03-16',
      state: 'closed',
      closedAt: 9000,
      daysMissedBefore: 0,
      ledger: [
        { at: 9000, currency: 'xp', amount: 42, reason: 'quest_reward', refType: 'quest', refId: 'q' },
        { at: 9000, currency: 'xp', amount: 10, reason: 'quest_reward', refType: 'quest', refId: 'q2' },
      ],
      progressPatch: { level: 2, xpIntoLevel: 52, streak: 1, bestStreak: 1, totalBankedXp: 52 },
      expirePlanId: VALID_PLAN.planId,
    });

    expect(days.getByDate('2026-03-16')?.state).toBe('closed');
    expect(new LedgerRepo(db).balance('xp')).toBe(52);
    expect(new ProgressRepo(db).get().level).toBe(2);
    expect(new QuestsRepo(db).listOpenByPlan(VALID_PLAN.planId)).toHaveLength(0);
  });

  it('closeDayTransaction rolls back everything when a ledger entry is invalid', () => {
    const db = freshTestDb();
    const plans = new PlansRepo(db);
    plans.insertCompiled(VALID_PLAN, compiled);
    const days = new DaysRepo(db);
    days.markOpened('2026-03-16', 1000);

    expect(() =>
      closeDayTransaction(db, {
        localDate: '2026-03-16',
        state: 'closed',
        closedAt: 9000,
        // currency 'bogus' violates the CHECK constraint mid-transaction
        ledger: [{ at: 9000, currency: 'bogus' as never, amount: 1, reason: 'x' }],
        progressPatch: { level: 9 },
        expirePlanId: VALID_PLAN.planId,
      }),
    ).toThrow();

    // Nothing persisted:
    expect(new LedgerRepo(db).balance('xp')).toBe(0);
    expect(new ProgressRepo(db).get().level).toBe(1);
    expect(days.getByDate('2026-03-16')?.state).toBe('active');
    expect(new QuestsRepo(db).listOpenByPlan(VALID_PLAN.planId).length).toBeGreaterThan(0);
  });

  it('applyMissedDaysTransaction writes penalty ledger and missed rows atomically', () => {
    const db = freshTestDb();
    applyMissedDaysTransaction(db, {
      localDates: ['2026-03-01', '2026-03-02'],
      xpLost: 120,
      goldLost: 30,
      at: 5000,
      progressPatch: { xpIntoLevel: 380, totalBankedXp: 4880, streak: 0, weeklyPenaltyRatio: 0.2 },
    });
    const days = new DaysRepo(db);
    expect(days.getByDate('2026-03-01')?.state).toBe('missed');
    expect(days.getByDate('2026-03-02')?.state).toBe('missed');
    const ledger = new LedgerRepo(db);
    expect(ledger.balance('xp')).toBe(-120);
    expect(ledger.balance('gold')).toBe(-30);
    expect(new ProgressRepo(db).get().streak).toBe(0);
  });

  it('gatePullTransaction deducts keys, grants rewards and persists pity atomically', () => {
    const db = freshTestDb();
    const ledger = new LedgerRepo(db);
    ledger.add({ at: 1, currency: 'keys', amount: 5, reason: 'quest_reward' });
    const gate = new GateRepo(db);

    // Failing persistGateState rolls everything back
    expect(() =>
      gatePullTransaction(
        db,
        { rarity: 'rare', keyCost: 3, reward: { kind: 'shards', amount: 3 }, at: 2 },
        () => {
          throw new Error('boom');
        },
      ),
    ).toThrow('boom');
    expect(ledger.balance('keys')).toBe(5);
    expect(ledger.balance('shards')).toBe(0);

    // Successful pull: keys down, shards up, pity persisted
    gatePullTransaction(
      db,
      { rarity: 'rare', keyCost: 3, reward: { kind: 'shards', amount: 3 }, at: 3 },
      () => gate.save({ pullsTotal: 1, pityRare: 0, pityEpic: 1, pityLegendary: 1, bannerJson: null }),
    );
    expect(ledger.balance('keys')).toBe(2);
    expect(ledger.balance('shards')).toBe(3);
    expect(gate.get().pullsTotal).toBe(1);

    // Item reward lands in inventory
    gatePullTransaction(
      db,
      { rarity: 'epic', keyCost: 0, reward: { kind: 'item', inventoryKey: 'streak_shield' }, at: 4 },
      () => {},
    );
    expect(new InventoryRepo(db).get('streak_shield')).toBe(1);
  });
});
