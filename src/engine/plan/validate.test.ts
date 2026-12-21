import { validatePlan } from './validate';
import { VALID_PLAN } from './fixtures';
import type { Plan } from '../types';

const planWith = (patch: (p: Plan) => void): Plan => {
  const p = JSON.parse(JSON.stringify(VALID_PLAN)) as Plan;
  patch(p);
  return p;
};
const codes = (r: { issues: { code: string }[] }) => r.issues.map((i) => i.code);

describe('validatePlan — happy path', () => {
  it('accepts the canonical valid plan', () => {
    const result = validatePlan(VALID_PLAN, { restedYesterday: true });
    expect(result.issues).toEqual([]);
    expect(result.ok).toBe(true);
  });
});

describe('validatePlan — schema failures short-circuit', () => {
  it('reports schema issues with SCHEMA code', () => {
    const bad = structuredClone(VALID_PLAN) as any;
    delete bad.planId;
    const result = validatePlan(bad);
    expect(result.ok).toBe(false);
    expect(codes(result)).toContain('SCHEMA');
  });
});

describe('validatePlan — bounds and caps', () => {
  it('rejects too many floors', () => {
    const p = planWith((plan) => {
      const f = plan.dungeons[0].floors[0];
      for (let i = 0; i < 4; i++) plan.dungeons[0].floors.push({ ...f, key: `extra-${i}` });
    });
    expect(codes(validatePlan(p, { restedYesterday: true }))).toContain('FLOOR_COUNT');
  });

  it('requires independent content for every date in a two-day plan', () => {
    const p = planWith((plan) => {
      plan.forDates = ['2026-03-16', '2026-03-17'];
      // With no second-day assignments, every item still belongs to day one.
    });
    expect(codes(validatePlan(p, { restedYesterday: true }))).toContain('EMPTY_DAY');
  });

  it('rejects too many quests per day', () => {
    const p = planWith((plan) => {
      const q = plan.quests[0];
      for (let i = 0; i < 8; i++) plan.quests.push({ ...q, key: `extra-${i}` });
    });
    expect(codes(validatePlan(p, { restedYesterday: true }))).toContain('TOO_MANY_QUESTS');
  });

  it('rejects effort above the mode cap', () => {
    const p = planWith((plan) => {
      for (const f of plan.dungeons[0].floors) f.effortMin = 90;
      plan.dungeons[0].bossFloor.effortMin = 90;
      plan.quests[0].effortMin = 90;
    });
    // Standard cap is 90; 90*3 floors + boss + standalone = 360 >> 90
    expect(codes(validatePlan(p, { restedYesterday: true }))).toContain('EFFORT_CAP');
  });

  it('rejects out-of-band predicted completion', () => {
    const p = planWith((plan) => {
      for (const f of plan.dungeons[0].floors) f.predictedP = 0.1;
      plan.dungeons[0].bossFloor.predictedP = 0.1;
      plan.quests[0].predictedP = 0.1;
    });
    expect(codes(validatePlan(p, { restedYesterday: true }))).toContain('PREDICTED_P_BAND');
  });

  it('enforces the stakes cap per mode', () => {
    const p = planWith((plan) => {
      plan.quests[0].stakes = { level: 2, kind: 'xp' };
    });
    // standard mode allows only stakes 0-1
    expect(codes(validatePlan(p, { restedYesterday: true }))).toContain('STAKES_CAP');
    // hard mode allows level 2
    doesNotThrow: {
      const ok = validatePlan({ ...p, mode: 'hard' }, { restedYesterday: true });
      expect(codes(ok)).not.toContain('STAKES_CAP');
    }
  });

  it('enforces interrupt-specific bounds', () => {
    const p = planWith((plan) => {
      plan.quests[0] = {
        ...plan.quests[0],
        kind: 'interrupt',
        timer: { type: 'start_within', minutes: 30 },
        effortMin: 20,
        intensity: 5,
      };
    });
    const c = codes(validatePlan(p, { restedYesterday: true }));
    expect(c).toContain('INTERRUPT_TIMER');
    expect(c).toContain('INTERRUPT_EFFORT');
    expect(c).toContain('INTERRUPT_INTENSITY');
  });

  it('start_within bounds', () => {
    const p = planWith((plan) => {
      plan.quests[0].timer = { type: 'start_within', minutes: 999 };
    });
    expect(codes(validatePlan(p, { restedYesterday: true }))).toContain('START_WITHIN_BOUNDS');
  });
});

describe('validatePlan — nudges', () => {
  it('accepts up to four nudges per day and rejects a fifth', () => {
    const ok = planWith((plan) => {
      plan.nudges = Array.from({ length: 4 }, (_, i) => ({
        key: `n${i}`,
        at: `${String(9 + i).padStart(2, '0')}:00`,
        text: `Nudge number ${i + 1}.`,
      }));
    });
    expect(codes(validatePlan(ok, { restedYesterday: true }))).not.toContain('TOO_MANY_NUDGES');

    const tooMany = planWith((plan) => {
      plan.nudges = Array.from({ length: 5 }, (_, i) => ({
        key: `n${i}`,
        at: '10:00',
        text: `Nudge number ${i + 1}.`,
      }));
    });
    expect(codes(validatePlan(tooMany, { restedYesterday: true }))).toContain('TOO_MANY_NUDGES');
  });

  it('runs the copy scanner over nudge text', () => {
    const caps = planWith((plan) => {
      plan.nudges = [{ key: 'n1', at: '10:00', text: 'START NOW PLEASE' }];
    });
    expect(codes(validatePlan(caps, { restedYesterday: true }))).toContain('COPY_ALL_CAPS');

    const emoji = planWith((plan) => {
      plan.nudges = [{ key: 'n1', at: '10:00', text: 'Drink water 💧' }];
    });
    expect(codes(validatePlan(emoji, { restedYesterday: true }))).toContain('COPY_EMOJI');
  });
});

describe('validatePlan — forbidden reward fields', () => {
  it('flags reward fields anywhere in the payload', () => {
    const raw = JSON.parse(JSON.stringify(VALID_PLAN)) as any;
    raw.quests[0].reward = 500;
    raw.dungeons[0].floors[0].gold = 100;
    const result = validatePlan(raw, { restedYesterday: true });
    expect(result.issues.filter((i) => i.code === 'REWARD_FIELD_FORBIDDEN')).toHaveLength(2);
  });
});

describe('validatePlan — copy rules', () => {
  it('flags all-caps words of 4+ letters', () => {
    const p = planWith((plan) => {
      plan.quests[0].title = 'FINISH THE REPORT';
    });
    expect(codes(validatePlan(p, { restedYesterday: true }))).toContain('COPY_ALL_CAPS');
  });

  it('allows short caps like IV or OK', () => {
    const p = planWith((plan) => {
      plan.quests[0].title = 'IV chapters, OK';
    });
    expect(codes(validatePlan(p, { restedYesterday: true }))).not.toContain('COPY_ALL_CAPS');
  });

  it('flags emoji', () => {
    const p = planWith((plan) => {
      plan.quests[0].objective = 'Run fast 🏃';
    });
    expect(codes(validatePlan(p, { restedYesterday: true }))).toContain('COPY_EMOJI');
  });

  it('flags exclamation marks for the default persona only', () => {
    const p = planWith((plan) => {
      plan.quests[0].title = 'Ship it!';
    });
    expect(codes(validatePlan(p, { restedYesterday: true }))).toContain('COPY_EXCLAMATION');
    const sarcastic = validatePlan({ ...p, persona: 'sarcastic' }, { restedYesterday: true });
    expect(codes(sarcastic)).not.toContain('COPY_EXCLAMATION');
  });
});

describe('validatePlan — world changes', () => {
  it('caps new stats at one per 7 days', () => {
    const p = planWith((plan) => {
      plan.worldChanges = [
        {
          kind: 'new_stat',
          name: 'Breathwork',
          description: 'breath control',
          evidence: ['quest history'],
        },
      ];
    });
    expect(
      codes(validatePlan(p, { restedYesterday: true, statsCreatedInLast7d: 1, totalStats: 3 })),
    ).toContain('NEW_STAT_CADENCE');
  });

  it('caps total stats at 6', () => {
    const p = planWith((plan) => {
      plan.worldChanges = [
        {
          kind: 'new_stat',
          name: 'Breathwork',
          description: 'breath control',
          evidence: ['quest history'],
        },
      ];
    });
    expect(
      codes(validatePlan(p, { restedYesterday: true, statsCreatedInLast7d: 0, totalStats: 6 })),
    ).toContain('NEW_STAT_CAP');
  });
});

describe('validatePlan — anti-repetition', () => {
  it('flags a quest nearly identical to a recent one', () => {
    const result = validatePlan(VALID_PLAN, {
      restedYesterday: true,
      recentQuestSummaries: ['Walk before the world wakes. Walk 20 minutes before 08:30'],
    });
    expect(codes(result)).toContain('ANTI_REPETITION');
  });

  it('passes clearly different quests', () => {
    const result = validatePlan(VALID_PLAN, {
      restedYesterday: true,
      recentQuestSummaries: ['Meditate for ten minutes at noon', 'Stretch hips before bed'],
    });
    expect(codes(result)).not.toContain('ANTI_REPETITION');
  });
});

describe('validatePlan — dungeon/mode consistency', () => {
  it('rejects mismatched failure outcome for the mode', () => {
    const p = planWith((plan) => {
      plan.dungeons[0].failureOutcome = 'rank_cost'; // standard requires reopen_smaller
    });
    expect(codes(validatePlan(p, { restedYesterday: true }))).toContain('FAILURE_OUTCOME_MODE');
  });
});
