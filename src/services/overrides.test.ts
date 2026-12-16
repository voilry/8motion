import { freshTestDb } from '../data/testUtils';
import { SettingsRepo } from '../data/repositories/settings';
import { PlansRepo } from '../data/repositories/plans';
import { QuestsRepo } from '../data/repositories/quests';
import { VALID_PLAN } from '../engine/plan/fixtures';
import { compilePlan } from '../engine/plan/compile';
import { activeOverride, applyOverrideToDate, clearOverride, setOverride } from './overrides';

const DATE = '2026-03-16';
const NOW = new Date(2026, 2, 16, 12, 0, 0);

function seed(db: ReturnType<typeof freshTestDb>) {
  const plan = { ...VALID_PLAN, forDates: [DATE] };
  const compiled = compilePlan(plan);
  new PlansRepo(db).insertCompiled(plan, compiled);
  return compiled;
}

function states(db: ReturnType<typeof freshTestDb>): Record<string, string> {
  return Object.fromEntries(
    db
      .all<{ local_key: string; state: string }>('SELECT local_key, state FROM quests')
      .map((r) => [r.local_key, r.state]),
  );
}

describe('overrides', () => {
  it('shrinks the day to the smallest non-boss quest when activated', () => {
    const db = freshTestDb();
    seed(db);
    setOverride(db, 'sick', null, NOW);

    expect(states(db)).toMatchObject({
      'quest-setup-1': 'offered',
      'floor-1': 'expired',
      'floor-2': 'expired',
      'boss-1': 'sealed',
    });
    expect(activeOverride(db, NOW)?.kind).toBe('sick');
  });

  it('keeps an in-progress quest instead of ripping it out from under the user', () => {
    const db = freshTestDb();
    const compiled = seed(db);
    const floor = compiled.quests.find((quest) => quest.key === 'floor-2')!;
    new QuestsRepo(db).setState(floor.id, 'in_progress', { startedAt: NOW.getTime() });

    const expired = applyOverrideToDate(db, DATE, NOW);
    expect(expired).toBe(2);
    expect(states(db)).toMatchObject({
      'quest-setup-1': 'expired',
      'floor-1': 'expired',
      'floor-2': 'in_progress',
      'boss-1': 'sealed',
    });
  });

  it('treats an expired override as inactive and can clear an active one', () => {
    const db = freshTestDb();
    new SettingsRepo(db).set('override', { active: true, kind: 'travel', until: '2026-03-15' });
    expect(activeOverride(db, NOW)).toBeNull();

    setOverride(db, 'exams', '2026-03-17', NOW);
    expect(activeOverride(db, NOW)?.kind).toBe('exams');
    clearOverride(db);
    expect(activeOverride(db, NOW)).toBeNull();
  });

  it('rejects an end date before today', () => {
    const db = freshTestDb();
    expect(() => setOverride(db, 'sick', '2026-03-15', NOW)).toThrow('before today');
  });
});
