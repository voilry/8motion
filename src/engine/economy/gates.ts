/**
 * Gates and pity (agent.md 11.4).
 *
 *   Pull cost: 3 keys. Base odds 70/25/4/1 (common/rare/epic/legendary).
 *   Pity: rare-or-better guaranteed by pull 10, epic-or-better by pull 40,
 *   legendary by pull 90. Counters persist across pulls and pulls are
 *   independent of day.
 *
 *   Duplicates convert to shards: 1/3/8/20.
 *   Shard shop guaranteed pick: rare 15, epic 40, legendary 100.
 */
import { GATES } from '../constants';
import type { Rarity } from '../types';

export interface PityState {
  pullsTotal: number;
  pityRare: number;
  pityEpic: number;
  pityLegendary: number;
}

export const INITIAL_PITY: PityState = { pullsTotal: 0, pityRare: 0, pityEpic: 0, pityLegendary: 0 };

export interface PullResult {
  rarity: Rarity;
  /** True when the pull was determined by pity rather than the open roll. */
  pityTriggered: 'rare' | 'epic' | 'legendary' | null;
  state: PityState;
}

const ORDER: Rarity[] = ['common', 'rare', 'epic', 'legendary'];

export function pull(rng: () => number, pity: PityState): PullResult {
  const next = { ...pity, pullsTotal: pity.pullsTotal + 1, pityRare: pity.pityRare + 1, pityEpic: pity.pityEpic + 1, pityLegendary: pity.pityLegendary + 1 };

  let rarity: Rarity;
  let pityTriggered: PullResult['pityTriggered'] = null;

  if (next.pityLegendary >= GATES.pityLegendaryAt) {
    rarity = 'legendary';
    pityTriggered = 'legendary';
  } else if (next.pityEpic >= GATES.pityEpicAt) {
    // epic-or-better, weights renormalized from base odds (4:1 epic:legendary)
    rarity = rng() < 0.8 ? 'epic' : 'legendary';
    pityTriggered = 'epic';
  } else if (next.pityRare >= GATES.pityRareAt) {
    // rare-or-better, weights renormalized (rare 25, epic 4, legendary 1)
    const r = rng();
    if (r < 25 / 30) rarity = 'rare';
    else if (r < 29 / 30) rarity = 'epic';
    else rarity = 'legendary';
    pityTriggered = 'rare';
  } else {
    const r = rng();
    if (r < GATES.odds.common) rarity = 'common';
    else if (r < GATES.odds.common + GATES.odds.rare) rarity = 'rare';
    else if (r < GATES.odds.common + GATES.odds.rare + GATES.odds.epic) rarity = 'epic';
    else rarity = 'legendary';
  }

  const rank = ORDER.indexOf(rarity);
  return {
    rarity,
    pityTriggered,
    state: {
      pullsTotal: next.pullsTotal,
      pityRare: rank >= 1 ? 0 : next.pityRare,
      pityEpic: rank >= 2 ? 0 : next.pityEpic,
      pityLegendary: rank >= 3 ? 0 : next.pityLegendary,
    },
  };
}

export function shardsForDuplicate(rarity: Rarity): number {
  return GATES.shardsPerDuplicate[rarity];
}

export function shopPickCost(rarity: Exclude<Rarity, 'common'>): number {
  return GATES.shopCost[rarity];
}

export function canAffordPick(shards: number, rarity: Exclude<Rarity, 'common'>): boolean {
  return shards >= GATES.shopCost[rarity];
}

/** Keys needed for one pull. Exported so UI can show the cost consistently. */
export const PULL_COST_KEYS = GATES.pullCost;
