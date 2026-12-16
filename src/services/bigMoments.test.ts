import { freshTestDb } from '../data/testUtils';
import { PlansRepo } from '../data/repositories/plans';
import { VALID_PLAN } from '../engine/plan/fixtures';
import { compilePlan } from '../engine/plan/compile';
import { completeQuest, startQuest } from './questActions';
import {
  announceClassChange,
  announceRankUpIfNeeded,
  dismissBigMoment,
  pendingBigMoments,
  resetBigMoments,
  subscribeBigMoments,
} from './bigMoments';

const DATE = '2026-03-16';
const T0 = new Date(2026, 2, 16, 12, 0, 0).getTime();

function seed(db: ReturnType<typeof freshTestDb>) {
  const plan = { ...VALID_PLAN, forDates: [DATE] };
  const compiled = compilePlan(plan);
  new PlansRepo(db).insertCompiled(plan, compiled);
  return compiled;
}

beforeEach(() => {
  resetBigMoments();
});

describe('big moments', () => {
  it('queues announcements and replays them to a late subscriber', () => {
    announceClassChange('Pathfinder', 'Two steady weeks.');
    const seen: string[] = [];
    const unsubscribe = subscribeBigMoments((m) => seen.push(m.title));
    expect(seen).toEqual(['Pathfinder']);
    expect(pendingBigMoments()).toHaveLength(1);
    dismissBigMoment(pendingBigMoments()[0]!.id);
    expect(pendingBigMoments()).toHaveLength(0);
    unsubscribe();
  });

  it('rank-up fires only when the rank band actually changes', () => {
    announceRankUpIfNeeded(1, 2);
    expect(pendingBigMoments()).toHaveLength(0);
    announceRankUpIfNeeded(9, 10);
    const moments = pendingBigMoments();
    expect(moments).toHaveLength(1);
    expect(moments[0]).toMatchObject({ kind: 'rank_up', title: 'Rank D', intensity: 'large' });
  });

  it('boss clear and dungeon cleared fire from a real boss completion', () => {
    const db = freshTestDb();
    const compiled = seed(db);
    const byKey = (key: string) => compiled.quests.find((q) => q.key === key)!;

    // Clear both floors before 15:00 → the hidden boss reveals itself.
    for (const key of ['floor-1', 'floor-2']) {
      const q = byKey(key);
      startQuest(db, q.id, T0);
      expect(completeQuest(db, q.id, T0 + 60_000).ok).toBe(true);
    }
    expect(pendingBigMoments()).toHaveLength(0);

    const boss = byKey('boss-1');
    startQuest(db, boss.id, T0 + 120_000);
    const result = completeQuest(db, boss.id, T0 + 180_000);
    expect(result.ok).toBe(true);
    expect(result.wasBoss).toBe(true);

    const kinds = pendingBigMoments().map((m) => m.kind);
    expect(kinds).toEqual(['boss_clear', 'dungeon_cleared']);
    expect(pendingBigMoments()[1]!.body).toBe('The Morning Deep');
  });

  it('no dungeon moment while a floor is still open', () => {
    const db = freshTestDb();
    const compiled = seed(db);
    const byKey = (key: string) => compiled.quests.find((q) => q.key === key)!;

    const floor = byKey('floor-1');
    startQuest(db, floor.id, T0);
    completeQuest(db, floor.id, T0 + 60_000);
    const boss = byKey('boss-1');
    startQuest(db, boss.id, T0 + 120_000);
    completeQuest(db, boss.id, T0 + 180_000);

    expect(pendingBigMoments().map((m) => m.kind)).toEqual(['boss_clear']);
  });
});
