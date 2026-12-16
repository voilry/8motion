/**
 * The taper (plan.md 9.6, agent.md 11.8): gamey layers fade as a habit
 * solidifies; identity and insight carry the weight instead.
 *
 * Code owns the weight. `gameyWeightFor` maps the world phase to the TAPER
 * constant; the two sampling helpers turn it into display/firing decisions:
 *
 *   - roll celebration: bonus/critical fanfare shows with probability =
 *     weight. The ledger is untouched — only the ceremony fades.
 *   - surprises (random events) and hidden-quest reveals fire with
 *     probability = weight once their condition holds. Sealed quests that
 *     never reveal are already excluded from the day tally (D-051), so a
 *     tapered reveal can never punish the player.
 *
 * All sampling goes through an injected RNG so simulations can prove the
 * frequencies actually move with the phase.
 */
import { TAPER } from '../constants';
import type { WorldPhase } from '../types';
import type { RollKind } from '../economy/roll';

export function gameyWeightFor(phase: WorldPhase): number {
  return TAPER.gameyWeight[phase];
}

/** Normal rolls are always quiet; bonus/critical fanfare tapers off. */
export function shouldCelebrateRoll(rng: () => number, phase: WorldPhase, kind: RollKind): boolean {
  if (kind === 'normal') return false;
  return rng() < gameyWeightFor(phase);
}

/** Surprise events (random_event) and hidden reveals taper by phase. */
export function shouldFireGameyEvent(rng: () => number, phase: WorldPhase): boolean {
  return rng() < gameyWeightFor(phase);
}
