import { mulberry32 } from '../rng';
import { gameyWeightFor, shouldCelebrateRoll, shouldFireGameyEvent } from './taper';
import type { WorldPhase } from '../types';

const PHASES: WorldPhase[] = ['awakening', 'calibration', 'growth', 'plateau', 'maintenance'];

function sample(phase: WorldPhase, n = 5000): number {
  const rng = mulberry32(12345);
  let hits = 0;
  for (let i = 0; i < n; i += 1) if (shouldFireGameyEvent(rng, phase)) hits += 1;
  return hits / n;
}

describe('taper', () => {
  it('maps every world phase to a weight and never increases', () => {
    const weights = PHASES.map(gameyWeightFor);
    expect(weights).toEqual([1, 1, 0.8, 0.6, 0.4]);
    for (let i = 1; i < weights.length; i += 1) {
      expect(weights[i]!).toBeLessThanOrEqual(weights[i - 1]!);
    }
  });

  it('surprise frequency drops as the habit solidifies', () => {
    const awakening = sample('awakening');
    const plateau = sample('plateau');
    const maintenance = sample('maintenance');
    expect(awakening).toBeGreaterThan(0.95);
    expect(plateau).toBeGreaterThan(0.52);
    expect(plateau).toBeLessThan(0.68);
    expect(maintenance).toBeGreaterThan(0.33);
    expect(maintenance).toBeLessThan(0.47);
    expect(awakening).toBeGreaterThan(maintenance);
  });

  it('normal rolls are never celebrated and bonus/critical fanfare tapers', () => {
    const rng = mulberry32(7);
    expect(shouldCelebrateRoll(rng, 'awakening', 'normal')).toBe(false);
    expect(shouldCelebrateRoll(rng, 'maintenance', 'normal')).toBe(false);

    const fanfare = (phase: WorldPhase) => {
      const r = mulberry32(99);
      let hits = 0;
      for (let i = 0; i < 2000; i += 1) if (shouldCelebrateRoll(r, phase, 'critical')) hits += 1;
      return hits / 2000;
    };
    expect(fanfare('awakening')).toBeGreaterThan(0.95);
    expect(fanfare('maintenance')).toBeLessThan(0.5);
  });
});
