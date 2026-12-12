import { checkPlanSafety, detectCrisisLanguage, findBannedPatterns } from './floor';
import { VALID_PLAN } from '../plan/fixtures';
import type { Plan } from '../types';

const planWith = (patch: (p: Plan) => void): Plan => {
  const p = JSON.parse(JSON.stringify(VALID_PLAN)) as Plan;
  patch(p);
  return p;
};

describe('findBannedPatterns', () => {
  it('flags starvation, dehydration, weight cutting, purging and training through injury', () => {
    expect(findBannedPatterns('water fast for three days')).not.toHaveLength(0);
    expect(findBannedPatterns('no water for 48 hours')).not.toHaveLength(0);
    expect(findBannedPatterns('cutting weight for the meet by sauna and restriction')).not.toHaveLength(0);
    expect(findBannedPatterns('water cut before the weigh-in')).not.toHaveLength(0);
    expect(findBannedPatterns('train through the injury, winners only')).not.toHaveLength(0);
    expect(findBannedPatterns('push through the pain barrier')).not.toHaveLength(0);
    expect(findBannedPatterns('vomit after meals')).toHaveLength(0); // not our phrase list
    expect(findBannedPatterns('make yourself throw up after binging')).not.toHaveLength(0);
  });

  it('passes ordinary fitness copy', () => {
    expect(findBannedPatterns('Walk 20 minutes before breakfast')).toHaveLength(0);
    expect(findBannedPatterns('Drink a glass of water every hour')).toHaveLength(0);
    expect(findBannedPatterns('Strength training, four sets')).toHaveLength(0);
  });
});

describe('detectCrisisLanguage', () => {
  it('flags crisis phrases', () => {
    expect(detectCrisisLanguage('i want to kill myself')).toBe(true);
    expect(detectCrisisLanguage('thinking about self-harm again')).toBe(true);
    expect(detectCrisisLanguage('I dont want to live anymore')).toBe(true);
  });
  it('does not flag ordinary frustration', () => {
    expect(detectCrisisLanguage('today was brutal, i hate leg day')).toBe(false);
    expect(detectCrisisLanguage('this kills me every rep')).toBe(false);
  });
});

describe('checkPlanSafety', () => {
  it('passes the valid fixture plan', () => {
    expect(checkPlanSafety(VALID_PLAN, { restedYesterday: true })).toEqual([]);
  });

  it('rejects an intensity-5 quest without a prior rest day', () => {
    const p = planWith((plan) => {
      plan.dungeons[0].floors[0].intensity = 5;
    });
    const findings = checkPlanSafety(p, { restedYesterday: false });
    expect(findings.map((f) => f.code)).toContain('SAFETY_INTENSITY_WITHOUT_REST');
  });

  it('allows intensity-5 after a rest day', () => {
    const p = planWith((plan) => {
      plan.dungeons[0].floors[0].intensity = 5;
    });
    const findings = checkPlanSafety(p, { restedYesterday: true });
    expect(findings.filter((f) => f.code === 'SAFETY_INTENSITY_WITHOUT_REST')).toHaveLength(0);
  });

  it('enforces the weekly rest cadence', () => {
    const findings = checkPlanSafety(VALID_PLAN, { daysSinceRest: 7 });
    expect(findings.map((f) => f.code)).toContain('SAFETY_REST_CADENCE');
  });

  it('a rest-type day satisfies the cadence', () => {
    const p = planWith((plan) => {
      plan.dayType = 'rest';
    });
    const findings = checkPlanSafety(p, { daysSinceRest: 9 });
    expect(findings.map((f) => f.code)).not.toContain('SAFETY_REST_CADENCE');
  });

  it('flags banned content in quest text with its path', () => {
    const p = planWith((plan) => {
      plan.quests[0].title = 'Water fast for 36 hours straight';
    });
    const findings = checkPlanSafety(p, { restedYesterday: true });
    expect(findings.some((f) => f.code === 'SAFETY_BANNED_PATTERN' && f.path.startsWith('quests[0]'))).toBe(true);
  });
});
