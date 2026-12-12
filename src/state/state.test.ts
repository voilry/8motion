import { freshTestDb } from '../data/testUtils';
import { SettingsRepo } from '../data/repositories/settings';
import { ProgressRepo } from '../data/repositories/progress';
import { LedgerRepo } from '../data/repositories/ledger';
import { DaysRepo } from '../data/repositories/days';
import { PlansRepo } from '../data/repositories/plans';
import { compilePlan } from '../engine/plan/compile';
import { VALID_PLAN } from '../engine/plan/fixtures';
import { resetAllStores, hydrateFromDatabase } from './hydrate';
import { useSettingsStore } from './settingsStore';
import { useProgressStore } from './progressStore';
import { useWalletStore } from './walletStore';
import { useDayStore } from './dayStore';
import { usePlanStore } from './planStore';

const compiled = compilePlan(VALID_PLAN);

beforeEach(() => resetAllStores());

describe('boot hydration', () => {
  it('hydrates an empty database to sane defaults', () => {
    const db = freshTestDb();
    const summary = hydrateFromDatabase(db, new Date(2026, 11, 13, 10, 0, 0));
    expect(summary.today).toBe('2026-12-13');
    expect(summary.planId).toBeNull();
    expect(useProgressStore.getState().level).toBe(1);
    expect(useProgressStore.getState().hydrated).toBe(true);
    expect(useWalletStore.getState().balances).toEqual({ xp: 0, gold: 0, keys: 0, shards: 0 });
    expect(useDayStore.getState().hydrated).toBe(true);
    expect(usePlanStore.getState().hydrated).toBe(true);
  });

  it('restores exact persisted state after a simulated restart', () => {
    const db = freshTestDb();
    new SettingsRepo(db).set('persona', 'sarcastic');
    new ProgressRepo(db).patch({ level: 7, xpIntoLevel: 13, streak: 9, totalBankedXp: 812 });
    const ledger = new LedgerRepo(db);
    ledger.add({ at: 1, currency: 'xp', amount: 500, reason: 'quest_reward' });
    ledger.add({ at: 2, currency: 'gold', amount: 120, reason: 'quest_reward' });
    ledger.add({ at: 3, currency: 'keys', amount: 2, reason: 'quest_reward' });
    ledger.add({ at: 4, currency: 'shards', amount: 5, reason: 'gate_duplicate' });
    new DaysRepo(db).ensure('2026-03-16');
    new DaysRepo(db).markOpened('2026-03-16', 1234);
    new PlansRepo(db).insertCompiled(VALID_PLAN, compiled);

    const summary = hydrateFromDatabase(db, new Date(2026, 2, 16, 10, 0, 0));

    expect(summary.planId).toBe(VALID_PLAN.planId);
    expect(summary.dayState).toBe('active');
    expect(useSettingsStore.getState().values['persona']).toBe('sarcastic');
    expect(useProgressStore.getState().level).toBe(7);
    expect(useProgressStore.getState().streak).toBe(9);
    expect(useWalletStore.getState().balances).toEqual({ xp: 500, gold: 120, keys: 2, shards: 5 });
    expect(useDayStore.getState().today).toBe('2026-03-16');
    expect(useDayStore.getState().openedAt).toBe(1234);
    expect(usePlanStore.getState().plan?.planId).toBe(VALID_PLAN.planId);
    expect(usePlanStore.getState().plan?.quests.length).toBeGreaterThan(0);
  });

  it('re-hydration after a transaction reflects the new ledger truth', () => {
    const db = freshTestDb();
    hydrateFromDatabase(db, new Date(2026, 11, 13, 10, 0, 0));
    expect(useWalletStore.getState().balances.xp).toBe(0);
    new LedgerRepo(db).add({ at: 9, currency: 'xp', amount: 77, reason: 'quest_reward' });
    hydrateFromDatabase(db, new Date(2026, 11, 13, 11, 0, 0));
    expect(useWalletStore.getState().balances.xp).toBe(77);
  });

  it('survives a corrupt plan row without crashing boot', () => {
    const db = freshTestDb();
    const plans = new PlansRepo(db);
    plans.insertCompiled(VALID_PLAN, compiled);
    db.run(`UPDATE plans SET plan_json = 'not json' WHERE id = ?`, [VALID_PLAN.planId]);
    const summary = hydrateFromDatabase(db, new Date(2026, 2, 16, 10, 0, 0));
    expect(summary.planParsed).toBe(false);
    expect(usePlanStore.getState().plan).toBeNull();
    expect(usePlanStore.getState().hydrated).toBe(true);
  });

  it('honors the day boundary setting when picking "today"', () => {
    const db = freshTestDb();
    new SettingsRepo(db).set('day_boundary', 6);
    // 05:30 with a 06:00 boundary → still "yesterday"
    const earlyMorning = hydrateFromDatabase(db, new Date(2026, 11, 13, 5, 30, 0));
    expect(earlyMorning.today).toBe('2026-12-12');
    resetAllStores();
    const daytime = hydrateFromDatabase(db, new Date(2026, 11, 13, 9, 0, 0));
    expect(daytime.today).toBe('2026-12-13');
  });
});
