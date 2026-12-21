/**
 * Reveal timing rules shared by Complete Day, the awakening finalization,
 * background auto-run and app-open catch-up (agent.md 15.4, D-009).
 */
import { freshTestDb } from '../data/testUtils';
import { SettingsRepo } from '../data/repositories/settings';
import {
  clearPendingReveal,
  readRevealMode,
  REVEAL_PENDING_KEY,
  settlePlanReveal,
} from './planReveal';

const TODAY = '2026-03-16';
const TOMORROW = '2026-03-17';

describe('plan reveal settlement', () => {
  it('defaults to morning reveal and keeps tomorrow pending', () => {
    const db = freshTestDb();
    expect(readRevealMode(db)).toBe('morning');

    const result = settlePlanReveal(db, TOMORROW, TODAY, 'submitted');
    expect(result).toEqual({ revealDate: TOMORROW, revealNow: false, pendingDate: TOMORROW });
    expect(new SettingsRepo(db).get(REVEAL_PENDING_KEY)).toBe(TOMORROW);
  });

  it('reveals immediately when configured and clears any pending date', () => {
    const db = freshTestDb();
    new SettingsRepo(db).set('reveal_mode', 'immediate');
    new SettingsRepo(db).set(REVEAL_PENDING_KEY, TOMORROW);

    const result = settlePlanReveal(db, TOMORROW, TODAY, 'submitted');
    expect(result).toEqual({ revealDate: TOMORROW, revealNow: true, pendingDate: null });
    expect(new SettingsRepo(db).get(REVEAL_PENDING_KEY)).toBeUndefined();
  });

  it('reveals a plan for today or earlier at once even in morning mode', () => {
    const db = freshTestDb();
    const todayResult = settlePlanReveal(db, TODAY, TODAY, 'fallback');
    expect(todayResult.revealNow).toBe(true);

    new SettingsRepo(db).set(REVEAL_PENDING_KEY, TODAY);
    const pastResult = settlePlanReveal(db, '2026-03-15', TODAY, 'submitted');
    expect(pastResult.revealNow).toBe(true);
    expect(new SettingsRepo(db).get(REVEAL_PENDING_KEY)).toBeUndefined();
  });

  it('does not mark a failed planning run as pending or revealable', () => {
    const db = freshTestDb();
    const result = settlePlanReveal(db, TOMORROW, TODAY, 'failed');
    expect(result).toEqual({ revealDate: TOMORROW, revealNow: false, pendingDate: null });
    expect(new SettingsRepo(db).get(REVEAL_PENDING_KEY)).toBeUndefined();
  });

  it('does not mark a locked or missing-plan run as pending or revealable', () => {
    const db = freshTestDb();
    const locked = settlePlanReveal(db, TOMORROW, TODAY, 'already_running');
    expect(locked).toEqual({ revealDate: TOMORROW, revealNow: false, pendingDate: null });
    expect(new SettingsRepo(db).get(REVEAL_PENDING_KEY)).toBeUndefined();

    const missing = settlePlanReveal(db, TODAY, TODAY, 'submitted', null);
    expect(missing).toEqual({ revealDate: TODAY, revealNow: false, pendingDate: null });
    expect(new SettingsRepo(db).get(REVEAL_PENDING_KEY)).toBeUndefined();
  });

  it('clears pending explicitly when the reveal screen enters', () => {
    const db = freshTestDb();
    new SettingsRepo(db).set(REVEAL_PENDING_KEY, TOMORROW);
    clearPendingReveal(db);
    expect(new SettingsRepo(db).get(REVEAL_PENDING_KEY)).toBeUndefined();
  });
});
