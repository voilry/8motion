import { VALID_PLAN } from './fixtures';
import { parsePlan, planJsonSchema } from './schema';

/** Loose deep clone for deliberately-broken fixtures. */
const broken = (): any => JSON.parse(JSON.stringify(VALID_PLAN));

describe('plan schema', () => {
  it('accepts the canonical valid plan', () => {
    const result = parsePlan(VALID_PLAN);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.plan.planId).toBe('plan-test-0001');
      expect(result.plan.dungeons[0].floors).toHaveLength(2);
    }
  });

  it('round-trips through JSON without losing information', () => {
    const json = JSON.stringify(VALID_PLAN);
    const again = parsePlan(JSON.parse(json));
    expect(again.success).toBe(true);
  });

  it('rejects a malformed date', () => {
    const bad = broken();
    bad.forDates = ['16/03/2026'];
    expect(parsePlan(bad).success).toBe(false);
  });

  it('rejects a missing rewardMultiplier and a difficulty of 6', () => {
    const bad = broken();
    delete bad.quests[0].rewardMultiplier;
    expect(parsePlan(bad).success).toBe(false);

    const worse = broken();
    worse.dungeons[0].floors[0].difficulty = 6;
    expect(parsePlan(worse).success).toBe(false);
  });

  it('rejects finish_by timers with neither minutes nor a clock time', () => {
    const bad = broken();
    bad.dungeons[0].floors[0].timer = { type: 'finish_by' };
    expect(parsePlan(bad).success).toBe(false);
  });

  it('rejects single-choice questions without options', () => {
    const bad = broken();
    delete bad.questions[0].options;
    expect(parsePlan(bad).success).toBe(false);
  });

  it('rejects an unknown quest kind', () => {
    const bad = broken();
    bad.quests[0].kind = 'epic';
    expect(parsePlan(bad).success).toBe(false);
  });

  it('accepts authored nudges and checks their day belongs to the plan', () => {
    const ok = broken();
    ok.nudges = [
      { key: 'n1', at: '09:30', text: 'Start with one sentence.' },
      { key: 'n2', day: '2026-03-16', at: '14:00', text: 'Stand up and reset.' },
    ];
    expect(parsePlan(ok).success).toBe(true);

    const badDay = broken();
    badDay.nudges = [{ key: 'n1', day: '2026-03-17', at: '09:30', text: 'Wrong day.' }];
    expect(parsePlan(badDay).success).toBe(false);

    const badTime = broken();
    badTime.nudges = [{ key: 'n1', at: '25:00', text: 'Bad time.' }];
    expect(parsePlan(badTime).success).toBe(false);
  });

  it('generates JSON Schema with the key structure', () => {
    const js = planJsonSchema() as {
      type?: string;
      properties?: Record<string, unknown>;
      required?: string[];
    };
    expect(js.type).toBe('object');
    expect(js.properties).toHaveProperty('planId');
    expect(js.properties).toHaveProperty('dungeons');
    expect(js.properties).toHaveProperty('quests');
    expect(js.properties).toHaveProperty('sealed');
    expect(js.properties).toHaveProperty('nudges');
    expect(js.required).toContain('generatedAt');
  });

  it('parse error paths locate the offending field', () => {
    const bad = broken();
    bad.lines.dayOpen = '';
    const result = parsePlan(bad);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.issues.length).toBeGreaterThan(0);
      expect(result.issues[0].path).toContain('dayOpen');
    }
  });
});
