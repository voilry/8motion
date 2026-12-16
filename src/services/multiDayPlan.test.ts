import { generateMockPlan } from '../ai/mock/mockPlanner';
import { freshTestDb } from '../data/testUtils';
import { PlansRepo } from '../data/repositories/plans';
import { QuestsRepo } from '../data/repositories/quests';
import { compilePlan } from '../engine/plan/compile';
import { validatePlan } from '../engine/plan/validate';
import { closeDayFor } from './closeDay';
import { loadDayBoard } from './gamePlan';

const DATES = ['2026-03-16', '2026-03-17'];

describe('two-day plans', () => {
  it('keeps each day independent through persistence, boards, and close', () => {
    const db = freshTestDb();
    const plan = generateMockPlan({
      forDates: DATES,
      mode: 'standard',
      persona: 'default',
      now: new Date(2026, 2, 15, 21, 30).getTime(),
      seed: 'two-day-contract',
    });
    expect(validatePlan(plan, { restedYesterday: true }).ok).toBe(true);

    const compiled = compilePlan(plan);
    expect(compiled.quests).toHaveLength(8);
    expect(compiled.questions.map((q) => q.day)).toEqual(DATES);
    new PlansRepo(db).insertCompiled(plan, compiled);

    const firstBoard = loadDayBoard(db, DATES[0]!);
    const secondBoard = loadDayBoard(db, DATES[1]!);
    expect(firstBoard?.quests).toHaveLength(4);
    expect(secondBoard?.quests).toHaveLength(4);
    expect(firstBoard?.quests.map((q) => q.id)).not.toEqual(secondBoard?.quests.map((q) => q.id));
    expect(firstBoard?.dungeonName).not.toBeNull();
    expect(secondBoard?.dungeonName).not.toBeNull();

    const secondBefore = new QuestsRepo(db)
      .listByPlan(plan.planId, DATES[1]!)
      .map((q) => [q.id, q.state]);
    const closed = closeDayFor(db, DATES[0]!, {
      now: new Date(2026, 2, 16, 21, 30).getTime(),
    });
    expect(closed.alreadyClosed).toBe(false);

    // Closing day one expires only day one's open quests. Day two remains
    // playable and still resolves to the same active two-day plan.
    expect(
      new QuestsRepo(db)
        .listByPlan(plan.planId, DATES[0]!)
        .filter((q) => q.state !== 'sealed')
        .every((q) => q.state === 'expired'),
    ).toBe(true);
    expect(
      new QuestsRepo(db).listByPlan(plan.planId, DATES[1]!).map((q) => [q.id, q.state]),
    ).toEqual(secondBefore);
    expect(new PlansRepo(db).activeForDate(DATES[1]!)?.id).toBe(plan.planId);
    expect(loadDayBoard(db, DATES[1]!)?.quests).toHaveLength(4);

    const questionDays = db.all<{ local_date: string }>(
      'SELECT local_date FROM question_cards WHERE plan_id = ? ORDER BY local_date',
      [plan.planId],
    );
    expect(questionDays).toEqual(DATES.map((local_date) => ({ local_date })));
  });
});
