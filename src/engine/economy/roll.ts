/**
 * Variance roll (agent.md 11.3) and key income (11.4).
 *
 *   normal 80% / bonus 17% / critical 3%
 *   bonus:    +50% gold, 25% chance of 1 key
 *   critical: +100% gold, +25% xp, guaranteed 1 key
 *   base reward is never affected by the roll.
 *
 * Keys: 1 per boss floor, 1 per 3 completed quests (counter carries),
 * 1 per critical.
 */
import { KEYS, ROLL } from '../constants';

export type RollKind = 'normal' | 'bonus' | 'critical';

export interface RollOutcome {
  kind: RollKind;
  /** Extra gold on top of the base (half of the final xp). */
  bonusGold: number;
  /** Extra xp on top of the base (criticals only). */
  bonusXp: number;
  keys: number;
}

export function rollCompletion(
  rng: () => number,
  baseXp: number,
  baseGold: number,
): RollOutcome {
  const r = rng();
  if (r < ROLL.normal) {
    return { kind: 'normal', bonusGold: 0, bonusXp: 0, keys: 0 };
  }
  if (r < ROLL.normal + ROLL.bonus) {
    const keys = rng() < ROLL.bonusKeyChance ? 1 : 0;
    return {
      kind: 'bonus',
      bonusGold: Math.floor(baseGold * ROLL.bonusGoldExtra),
      bonusXp: 0,
      keys,
    };
  }
  return {
    kind: 'critical',
    bonusGold: Math.floor(baseGold * ROLL.criticalGoldExtra),
    bonusXp: Math.round(baseXp * ROLL.criticalXpExtra),
    keys: 1,
  };
}

export interface KeyCounters {
  questsSinceKey: number;
}

export interface KeyAward {
  keys: number;
  counters: KeyCounters;
}

/**
 * Keys earned for one completed quest from cadence rules only:
 * boss floors pay 1 outright; every 3rd completion pays 1 (counter carries).
 * Roll-based keys (bonus/critical) come from rollCompletion, not here.
 */
export function keysForCompletion(
  counters: KeyCounters,
  opts: { isBossFloor: boolean },
): KeyAward {
  let keys = 0;
  if (opts.isBossFloor) keys += KEYS.perBossFloor;
  let n = counters.questsSinceKey + 1;
  if (n >= KEYS.perQuests) {
    keys += 1;
    n = 0;
  }
  return { keys, counters: { questsSinceKey: n } };
}
