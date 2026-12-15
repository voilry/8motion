/**
 * Sealed content runtime (agent.md T5.7): hidden quests stay sealed until
 * their condition holds inside the event window, then reveal exactly once.
 */
import { freshTestDb } from '../data/testUtils';
import { PlansRepo } from '../data/repositories/plans';
import { QuestsRepo } from '../data/repositories/quests';
import { VALID_PLAN } from '../engine/plan/fixtures';
import { compilePlan, type CompiledPlan } from '../engine/plan/compile';
import { completeQuest, startQuest } from './questActions';
import { evaluateSealedEvents, subscribeSealedEvents } from './sealedEvents';
import type { SqlDatabase } from '../data/db/driver';
import type { Plan } from '../engine/types';

const DATE = '2026-03-16';

function seed(db: SqlDatabase, overrides: Partial<Plan> = {}): CompiledPlan {
  const plan = { ...VALID_PLAN, forDates: [DATE], ...overrides };
  const compiled = compilePlan(plan);
  new PlansRepo(db).insertCompiled(plan, compiled);
  return compiled;
}

function bossState(db: SqlDatabase, compiled: CompiledPlan): string {
  const boss = compiled.quests.find((q) => q.isBoss)!;
  return new QuestsRepo(db).get(boss.id)!.state;
}

describe('evaluateSealedEvents', () => {
  it('keeps the hidden quest sealed while no floor has been cleared', () => {
    const db = freshTestDb();
    const compiled = seed(db);
    const fired = evaluateSealedEvents(db, new Date(2026, 2, 16, 13, 0, 0));
    expect(fired).toEqual([]);
    expect(bossState(db, compiled)).toBe('sealed');
  });

  it('under-fires outside the event window even when the condition holds', () => {
    const db = freshTestDb();
    const compiled = seed(db);
    const floor = compiled.quests.find((q) => q.key === 'floor-1')!;
    // Cleared at 08:00, evaluated at 09:00 — the window opens at 12:00.
    new QuestsRepo(db).setState(floor.id, 'completed', {
      endedAt: new Date(2026, 2, 16, 8, 0, 0).getTime(),
    });
    const fired = evaluateSealedEvents(db, new Date(2026, 2, 16, 9, 0, 0));
    expect(fired).toEqual([]);
    expect(bossState(db, compiled)).toBe('sealed');
  });

  it("does not reveal a future plan even when its condition's inputs hold", () => {
    const db = freshTestDb();
    const compiled = seed(db);
    const floor = compiled.quests.find((q) => q.key === 'floor-1')!;
    new QuestsRepo(db).setState(floor.id, 'completed', {
      endedAt: new Date(2026, 2, 15, 8, 0, 0).getTime(),
    });

    // Same time window and a cleared floor, but the plan is for tomorrow.
    expect(evaluateSealedEvents(db, new Date(2026, 2, 15, 13, 0, 0))).toEqual([]);
    expect(bossState(db, compiled)).toBe('sealed');
  });

  it('holds a random event until its compiled fire instant', () => {
    const db = freshTestDb();
    const compiled = seed(db, {
      sealed: [
        {
          ...VALID_PLAN.sealed[0]!,
          condition: { leaf: 'random_window', from: '12:00', to: '20:00', seed: 'fixed' },
        },
      ],
    });
    const sealedId = compiled.sealedEvents[0]!.id;
    const fireAt = new Date(2026, 2, 16, 16, 0, 0).getTime();
    db.run('UPDATE sealed_events SET fire_at = ? WHERE id = ?', [fireAt, sealedId]);

    expect(evaluateSealedEvents(db, new Date(2026, 2, 16, 15, 0, 0))).toEqual([]);
    expect(bossState(db, compiled)).toBe('sealed');
    expect(evaluateSealedEvents(db, new Date(2026, 2, 16, 16, 0, 0))).toHaveLength(1);
    expect(bossState(db, compiled)).toBe('offered');
  });

  it('reveals the hidden quest on completion and notifies subscribers once', () => {
    const db = freshTestDb();
    const compiled = seed(db);
    const floor = compiled.quests.find((q) => q.key === 'floor-1')!;
    const announced: string[] = [];
    const unsubscribe = subscribeSealedEvents((events) => {
      for (const e of events) announced.push(e.eventId);
    });

    const t0 = new Date(2026, 2, 16, 12, 30, 0).getTime();
    expect(startQuest(db, floor.id, t0).ok).toBe(true);
    expect(completeQuest(db, floor.id, t0 + 60_000).ok).toBe(true);

    // The completion itself evaluated the conditions: the boss is now playable.
    const sealedId = compiled.sealedEvents[0]!.id;
    expect(bossState(db, compiled)).toBe('offered');
    expect(announced).toEqual([sealedId]);
    expect(
      db.first<{ state: string }>(`SELECT state FROM sealed_events WHERE id = ?`, [sealedId])!
        .state,
    ).toBe('fired');

    // Idempotent: nothing fires twice.
    expect(evaluateSealedEvents(db, new Date(2026, 2, 16, 14, 0, 0))).toEqual([]);
    expect(announced).toEqual([sealedId]);
    unsubscribe();
  });
});
