import { scoreQuestPrediction, summarizeDay } from './prediction';
import { nextWorldPhase, PHASE_THRESHOLDS } from './world/phase';

describe('prediction scoring', () => {
  it('maps outcomes to 1 / 0.5 / 0', () => {
    expect(scoreQuestPrediction('q', 0.5, 'completed').actual).toBe(1);
    expect(scoreQuestPrediction('q', 0.5, 'partial').actual).toBe(0.5);
    expect(scoreQuestPrediction('q', 0.5, 'failed').actual).toBe(0);
  });

  it('computes absolute error and bias', () => {
    const s = summarizeDay(0.75, [
      { questKey: 'a', predicted: 0.8, outcome: 'completed' }, // +0.2
      { questKey: 'b', predicted: 0.8, outcome: 'failed' },    // −0.8
      { questKey: 'c', predicted: 0.6, outcome: 'partial' },   // −0.1
    ]);
    expect(s.meanAbsoluteError).toBeCloseTo((0.2 + 0.8 + 0.1) / 3, 5);
    expect(s.bias).toBeCloseTo((0.2 - 0.8 - 0.1) / 3, 5);
    expect(s.actualCompletion).toBeCloseTo((1 + 0 + 0.5) / 3, 5);
    expect(s.dayError).toBeCloseTo(s.actualCompletion - 0.75, 5);
  });

  it('clamps out-of-range predictions', () => {
    expect(scoreQuestPrediction('q', 1.4, 'completed').error).toBe(0);
    expect(scoreQuestPrediction('q', -0.2, 'failed').error).toBe(0);
  });
});

describe('world phase transitions', () => {
  const base = {
    closedDays: 0,
    weeksFlatStats: 0,
    weeksSteadyStreak: 0,
    userRequestedMaintenance: false,
    aiProposedMaintenance: false,
  };

  it('awakening -> calibration after the first closed day', () => {
    expect(nextWorldPhase('awakening', base)).toBe('awakening');
    expect(nextWorldPhase('awakening', { ...base, closedDays: 1 })).toBe('calibration');
  });

  it('calibration -> growth after the threshold', () => {
    expect(nextWorldPhase('calibration', { ...base, closedDays: PHASE_THRESHOLDS.calibrationToGrowthDays - 1 })).toBe('calibration');
    expect(nextWorldPhase('calibration', { ...base, closedDays: PHASE_THRESHOLDS.calibrationToGrowthDays })).toBe('growth');
  });

  it('growth -> plateau only after sustained flat stats', () => {
    expect(nextWorldPhase('growth', { ...base, weeksFlatStats: 2 })).toBe('growth');
    expect(nextWorldPhase('growth', { ...base, weeksFlatStats: 3 })).toBe('plateau');
  });

  it('plateau -> maintenance needs steady weeks AND consent (user or AI + code)', () => {
    const steady = { ...base, weeksSteadyStreak: 8 };
    expect(nextWorldPhase('plateau', steady)).toBe('plateau');
    expect(nextWorldPhase('plateau', { ...steady, userRequestedMaintenance: true })).toBe('maintenance');
    expect(nextWorldPhase('plateau', { ...steady, aiProposedMaintenance: true })).toBe('maintenance');
    expect(nextWorldPhase('plateau', { ...steady, weeksSteadyStreak: 7, userRequestedMaintenance: true })).toBe('plateau');
  });

  it('never regresses', () => {
    expect(nextWorldPhase('maintenance', base)).toBe('maintenance');
    expect(nextWorldPhase('growth', base)).toBe('growth');
  });
});
