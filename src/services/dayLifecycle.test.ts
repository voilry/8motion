import { freshTestDb } from '../data/testUtils';
import { SettingsRepo } from '../data/repositories/settings';
import { ProgressRepo } from '../data/repositories/progress';
import { DaysRepo } from '../data/repositories/days';
import { LedgerRepo } from '../data/repositories/ledger';
import { reconcileOnOpen } from './dayLifecycle';

const at = (iso: string) => new Date(`${iso}T12:00:00`);

describe('reconcileOnOpen', () => {
  it('creates and activates today on a fresh install', () => {
    const db = freshTestDb();
    const result = reconcileOnOpen(db, at('2026-12-10'));
    expect(result.today).toBe('2026-12-10');
    expect(result.newlyMissed).toEqual([]);
    expect(result.todayCreated).toBe(true);
    const row = new DaysRepo(db).getByDate('2026-12-10');
    expect(row?.state).toBe('active');
    expect(new ProgressRepo(db).get().lastOpenedDate).toBe('2026-12-10');
  });

  it('is idempotent within the same day', () => {
    const db = freshTestDb();
    reconcileOnOpen(db, at('2026-12-10'));
    const second = reconcileOnOpen(db, at('2026-12-10'));
    expect(second.newlyMissed).toEqual([]);
    expect(second.todayCreated).toBe(false);
  });

  it('returns an unclosed previous day without inventing a missed-day penalty', () => {
    const db = freshTestDb();
    reconcileOnOpen(db, at('2026-12-10'));

    const result = reconcileOnOpen(db, at('2026-12-11'));
    expect(result.newlyMissed).toEqual([]);
    expect(result.penalty).toBeNull();
    expect(result.pendingCloseDate).toBe('2026-12-10');
    expect(new DaysRepo(db).getByDate('2026-12-10')?.state).toBe('active');
    expect(new DaysRepo(db).getByDate('2026-12-11')?.state).toBe('active');
  });

  it('penalizes a 3-day gap once, at hard-mode rates', () => {
    const db = freshTestDb();
    new ProgressRepo(db).patch({
      mode: 'hard',
      lastOpenedDate: '2026-12-07',
      totalBankedXp: 1000,
      xpIntoLevel: 500,
      level: 10,
    });
    const ledger = new LedgerRepo(db);
    ledger.add({ at: 1, currency: 'xp', amount: 1000, reason: 'quest_reward' });
    ledger.add({ at: 2, currency: 'gold', amount: 500, reason: 'quest_reward' });

    const result = reconcileOnOpen(db, at('2026-12-10'));
    expect(result.newlyMissed).toEqual(['2026-12-08', '2026-12-09']);
    expect(result.penaltyApplied).toBe(true);
    // Standard formula for hard: 10% per day, capped 25% per week.
    const progress = new ProgressRepo(db).get();
    expect(progress.totalBankedXp).toBeLessThan(1000);
    expect(progress.streak).toBe(0);
    expect(ledger.balance('gold')).toBeLessThan(500);
    expect(new DaysRepo(db).getByDate('2026-12-08')?.state).toBe('missed');

    // Re-running does not double-count.
    const again = reconcileOnOpen(db, at('2026-12-10'));
    expect(again.newlyMissed).toEqual([]);
    expect(new ProgressRepo(db).get().totalBankedXp).toBe(progress.totalBankedXp);
  });

  it('does not penalize days that are already closed', () => {
    const db = freshTestDb();
    new ProgressRepo(db).patch({ lastOpenedDate: '2026-12-07', totalBankedXp: 1000 });
    const days = new DaysRepo(db);
    days.ensure('2026-12-08');
    days.markClosed('2026-12-08', { state: 'closed', closedAt: Date.now() });

    const result = reconcileOnOpen(db, at('2026-12-10'));
    expect(result.newlyMissed).toEqual(['2026-12-09']);
  });

  it('honors an active override: days marked missed, no penalty', () => {
    const db = freshTestDb();
    new ProgressRepo(db).patch({
      mode: 'no_mercy',
      lastOpenedDate: '2026-12-08',
      totalBankedXp: 1000,
      xpIntoLevel: 400,
      streak: 5,
    });
    new SettingsRepo(db).set('override', { active: true, until: '2026-12-31' });

    const result = reconcileOnOpen(db, at('2026-12-10'));
    expect(result.newlyMissed).toEqual(['2026-12-09']);
    expect(result.penaltyApplied).toBe(false);
    const p = new ProgressRepo(db).get();
    expect(p.totalBankedXp).toBe(1000);
    expect(p.xpIntoLevel).toBe(400);
    expect(p.streak).toBe(5); // override keeps the streak alive
  });

  it('treats a null lastOpenedDate as a fresh start (no retroactive penalties)', () => {
    const db = freshTestDb();
    const result = reconcileOnOpen(db, at('2026-12-10'));
    expect(result.newlyMissed).toEqual([]);
  });
});
