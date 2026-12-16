import { freshTestDb } from '../data/testUtils';
import { PlansRepo } from '../data/repositories/plans';
import { ProgressRepo } from '../data/repositories/progress';
import { VALID_PLAN } from '../engine/plan/fixtures';
import { compilePlan } from '../engine/plan/compile';
import { evidenceHolds, supportedInsights } from './insights';

const DATE = '2026-03-16';

function seed(db: ReturnType<typeof freshTestDb>) {
  const plan = { ...VALID_PLAN, forDates: [DATE] };
  const compiled = compilePlan(plan);
  new PlansRepo(db).insertCompiled(plan, compiled);
  return compiled;
}

function completeAt(
  db: ReturnType<typeof freshTestDb>,
  id: string,
  hour: number,
  minute = 0,
  category = 'body',
) {
  const at = new Date(2026, 2, 16, hour, minute, 0).getTime();
  db.run(
    `UPDATE quests SET state = 'completed', ended_at = ?, category = ? WHERE id = ?`,
    [at, category, id],
  );
}

describe('insight evidence', () => {
  it('plain string candidates never surface', () => {
    const db = freshTestDb();
    seed(db);
    expect(supportedInsights(db, ['Something wise'], DATE)).toEqual([]);
  });

  it('completions_before counts only completed quests inside the lookback window', () => {
    const db = freshTestDb();
    const compiled = seed(db);
    const q = compiled.quests[0]!;
    expect(
      evidenceHolds(db, { kind: 'completions_before', time: '07:00', minCount: 1 }, DATE),
    ).toBe(false);

    completeAt(db, q.id, 6, 30);
    expect(
      evidenceHolds(db, { kind: 'completions_before', time: '07:00', minCount: 1 }, DATE),
    ).toBe(true);
    expect(
      evidenceHolds(db, { kind: 'completions_before', time: '06:00', minCount: 1 }, DATE),
    ).toBe(false);
  });

  it('completions_before ignores completions older than the lookback window', () => {
    const db = freshTestDb();
    const compiled = seed(db);
    completeAt(db, compiled.quests[0]!.id, 6);
    db.run(`UPDATE quests SET local_date = '2026-02-01' WHERE id = ?`, [compiled.quests[0]!.id]);
    expect(
      evidenceHolds(db, { kind: 'completions_before', time: '07:00', minCount: 1 }, DATE),
    ).toBe(false);
  });

  it('category_completion needs enough samples and the requested rate', () => {
    const db = freshTestDb();
    const compiled = seed(db);
    completeAt(db, compiled.quests[0]!.id, 8, 0, 'body');
    db.run(`UPDATE quests SET state = 'expired', category = 'body' WHERE id = ?`, [
      compiled.quests[1]!.id,
    ]);
    completeAt(db, compiled.quests[2]!.id, 9, 0, 'body');

    // Three terminal samples in 'body', two completed → rate 2/3.
    expect(
      evidenceHolds(db, { kind: 'category_completion', category: 'body', minRate: 0.6, minSamples: 2 }, DATE),
    ).toBe(true);
    expect(
      evidenceHolds(db, { kind: 'category_completion', category: 'body', minRate: 0.8, minSamples: 2 }, DATE),
    ).toBe(false);
    expect(
      evidenceHolds(db, { kind: 'category_completion', category: 'body', minRate: 0.6, minSamples: 4 }, DATE),
    ).toBe(false);
    expect(
      evidenceHolds(db, { kind: 'category_completion', category: 'mind', minRate: 0.6, minSamples: 2 }, DATE),
    ).toBe(false);
  });

  it('streak and total completion evidence read live progress/quests', () => {
    const db = freshTestDb();
    const compiled = seed(db);
    expect(evidenceHolds(db, { kind: 'streak_gte', days: 2 }, DATE)).toBe(false);
    new ProgressRepo(db).patch({ streak: 3 });
    expect(evidenceHolds(db, { kind: 'streak_gte', days: 2 }, DATE)).toBe(true);

    expect(evidenceHolds(db, { kind: 'total_completions_gte', count: 1 }, DATE)).toBe(false);
    completeAt(db, compiled.quests[0]!.id, 9);
    expect(evidenceHolds(db, { kind: 'total_completions_gte', count: 1 }, DATE)).toBe(true);
    expect(evidenceHolds(db, { kind: 'total_completions_gte', count: 2 }, DATE)).toBe(false);
  });

  it('supportedInsights returns only verified texts in plan order', () => {
    const db = freshTestDb();
    new ProgressRepo(db).patch({ streak: 5 });
    const texts = supportedInsights(
      db,
      [
        'bare string',
        { text: 'Chain unbroken', evidence: { kind: 'streak_gte', days: 5 } },
        { text: 'Too early', evidence: { kind: 'total_completions_gte', count: 1 } },
        { text: 'Also true', evidence: { kind: 'streak_gte', days: 1 } },
      ],
      DATE,
    );
    expect(texts).toEqual(['Chain unbroken', 'Also true']);
  });
});
