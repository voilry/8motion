import { freshTestDb } from '../data/testUtils';
import { PlansRepo } from '../data/repositories/plans';
import { QuestionsRepo, QuestsRepo } from '../data/repositories/quests';
import { SettingsRepo } from '../data/repositories/settings';
import { VALID_PLAN } from '../engine/plan/fixtures';
import { compilePlan, type CompiledPlan } from '../engine/plan/compile';
import { answerQuestion, nextQuestion, skipQuestion, validateAnswer } from './questions';
import type { Plan } from '../engine/types';
import type { SqlDatabase } from '../data/db/driver';

const DATE = '2026-03-16';
const NOW = new Date(2026, 2, 16, 12, 0, 0);

function seed(db: SqlDatabase, overrides: Partial<Plan> = {}): CompiledPlan {
  const plan = { ...VALID_PLAN, forDates: [DATE], ...overrides };
  const compiled = compilePlan(plan);
  new PlansRepo(db).insertCompiled(plan, compiled);
  return compiled;
}

describe('question cards', () => {
  it('offers the pending question, records an answer and queues it for the next run', () => {
    const db = freshTestDb();
    seed(db);
    const next = nextQuestion(db, NOW);
    expect(next.status).toBe('question');
    if (next.status !== 'question') return;
    expect(next.question.row.type).toBe('single');
    expect(next.question.options).toEqual(['Low', 'Steady', 'High']);

    expect(answerQuestion(db, next.question.row.id, 'Steady', NOW)).toEqual({ ok: true });
    expect(new QuestionsRepo(db).get(next.question.row.id)?.state).toBe('answered');
    expect(
      db.first<{ type: string }>(`SELECT type FROM event_log WHERE type = 'question_answered'`),
    ).toEqual({ type: 'question_answered' });
    expect(nextQuestion(db, NOW).status).toBe('none');
  });

  it('rejects invalid answers without consuming the card', () => {
    const db = freshTestDb();
    seed(db);
    const next = nextQuestion(db, NOW);
    if (next.status !== 'question') throw new Error('question missing');
    expect(answerQuestion(db, next.question.row.id, 'Explosive', NOW)).toEqual({
      ok: false,
      reason: 'invalid_answer',
    });
    expect(new QuestionsRepo(db).get(next.question.row.id)?.state).toBe('pending');
  });

  it('hides cards behind a sealed question event until the event fires', () => {
    const db = freshTestDb();
    seed(db, {
      sealed: [
        {
          id: 'question-gate',
          type: 'question',
          payloadRef: 'q-1',
          condition: { leaf: 'floors_done_before', time: '15:00' },
          window: { start: '12:00', end: '20:00' },
          maxFires: 1,
        },
      ],
    });
    expect(nextQuestion(db, NOW).status).toBe('none');

    db.run(`UPDATE sealed_events SET state = 'fired', fired_at = ?`, [NOW.getTime()]);
    expect(nextQuestion(db, NOW).status).toBe('question');
  });

  it('never covers a quest that is in progress', () => {
    const db = freshTestDb();
    const compiled = seed(db);
    const floor = compiled.quests.find((quest) => quest.key === 'floor-1')!;
    new QuestsRepo(db).setState(floor.id, 'in_progress', { startedAt: NOW.getTime() });

    expect(nextQuestion(db, NOW)).toEqual({ status: 'quest_running' });
    const pending = new QuestionsRepo(db).pending(compiled.planId, DATE)[0]!;
    expect(answerQuestion(db, pending.id, 'High', NOW)).toEqual({
      ok: false,
      reason: 'quest_running',
    });
  });

  it('stays quiet while an override is active', () => {
    const db = freshTestDb();
    seed(db);
    new SettingsRepo(db).set('override', { active: true, kind: 'sick', startedAt: NOW.getTime() });
    expect(nextQuestion(db, NOW)).toEqual({ status: 'none' });
    const row = new QuestionsRepo(db).pending(undefined, DATE)[0]!;
    expect(skipQuestion(db, row.id, NOW)).toEqual({ ok: false, reason: 'not_available' });
  });

  it('enforces the two-card daily budget', () => {
    const db = freshTestDb();
    const compiled = seed(db);
    const template = new QuestionsRepo(db).pending(compiled.planId, DATE)[0]!;
    db.run(
      `INSERT INTO question_cards (
         id, plan_id, local_key, local_date, type, prompt, options_json,
         target_file, reason, state
       ) VALUES (?, ?, 'q-extra', ?, 'single', 'Energy now?', '["Low","Steady","High"]', 'user/patterns.md', 'capacity', 'pending')`,
      ['q-extra', compiled.planId, DATE],
    );

    const first = nextQuestion(db, NOW);
    if (first.status !== 'question') throw new Error('expected first question');
    expect(answerQuestion(db, first.question.row.id, 'Steady', NOW)).toEqual({ ok: true });
    const second = nextQuestion(db, NOW);
    if (second.status !== 'question') throw new Error('expected second question');
    expect(answerQuestion(db, second.question.row.id, 'Low', NOW)).toEqual({ ok: true });

    expect(nextQuestion(db, NOW)).toEqual({ status: 'cap_reached' });
    expect(template.id).not.toBe('q-extra');
  });
});

describe('question answer validation', () => {
  const base = {
    id: 'q',
    plan_id: 'p',
    local_key: 'q',
    local_date: DATE,
    prompt: 'Prompt',
    target_file: 'user/patterns.md',
    reason: 'test',
    state: 'pending' as const,
    answer_json: null,
    answered_at: null,
    options_json: null,
    min_value: null,
    max_value: null,
  };

  it('validates multi, ranking, slider and text shapes', () => {
    expect(
      validateAnswer({ ...base, type: 'multi', options_json: '["a","b","c"]' }, ['a', 'b']),
    ).toBe(true);
    expect(validateAnswer({ ...base, type: 'multi', options_json: '["a","b"]' }, ['a', 'a'])).toBe(
      false,
    );
    expect(
      validateAnswer({ ...base, type: 'ranking', options_json: '["a","b","c"]' }, ['c', 'a', 'b']),
    ).toBe(true);
    expect(validateAnswer({ ...base, type: 'ranking', options_json: '["a","b"]' }, ['a'])).toBe(
      false,
    );
    expect(validateAnswer({ ...base, type: 'slider', min_value: 1, max_value: 5 }, 4)).toBe(true);
    expect(validateAnswer({ ...base, type: 'slider', min_value: 1, max_value: 5 }, 6)).toBe(false);
    expect(validateAnswer({ ...base, type: 'text' }, '  a useful answer  ')).toBe(true);
    expect(validateAnswer({ ...base, type: 'text' }, '   ')).toBe(false);
  });
});
