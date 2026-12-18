/**
 * XP, levels, ranks, quest rewards and streaks (agent.md 11.1, 11.2).
 *
 *   xpToNext(level) = round(60 + 45 · level^1.25)
 *   rank: E 1-9, D 10-19, C 20-34, B 35-54, A 55-79, S 80+
 *   reward = base[difficulty] × rewardMultiplier × (1 + streakBonus)
 *   streakBonus = min(2% × consecutive closed days, 30%)
 *   partial completion pays 50%
 */
import { LEVELS, REWARDS, STAKES } from '../constants';
import type { Rank, Stakes } from '../types';

export function xpToNext(level: number): number {
  const l = Math.max(1, Math.floor(level));
  return Math.round(LEVELS.base + LEVELS.slope * Math.pow(l, LEVELS.exponent));
}

export function rankForLevel(level: number): Rank {
  let rank: Rank = 'E';
  for (const band of LEVELS.rankBands) {
    if (level >= band.minLevel) rank = band.rank as Rank;
  }
  return rank;
}

export interface LevelProgress {
  level: number;
  xpIntoLevel: number;
}

/** Add xp, levelling as many times as needed. Carries overflow into the next level. */
export function applyXp(current: LevelProgress, xp: number): LevelProgress & { levelsGained: number } {
  let { level, xpIntoLevel } = current;
  let pool = Math.max(0, Math.floor(xp));
  let levelsGained = 0;
  xpIntoLevel += pool;
  while (xpIntoLevel >= xpToNext(level)) {
    xpIntoLevel -= xpToNext(level);
    level += 1;
    levelsGained += 1;
  }
  return { level, xpIntoLevel, levelsGained };
}

/** Total-xp inverse helper for migration/tests: not used by the game loop. */
export function totalXpForLevel(level: number): number {
  let total = 0;
  for (let l = 1; l < level; l++) total += xpToNext(l);
  return total;
}

export interface RewardInput {
  /** 1..5 */
  difficulty: number;
  /** AI-set multiplier within bounds (schema-enforced). */
  rewardMultiplier: number;
  /** Consecutive closed days including this one. */
  streakDays: number;
  partial?: boolean;
}

export interface QuestReward {
  xp: number;
  gold: number;
  /** Pre-multiplier base, exposed for UI/debug. */
  baseXp: number;
  streakBonus: number;
}

export function questReward({ difficulty, rewardMultiplier, streakDays, partial = false }: RewardInput): QuestReward {
  const idx = Math.min(Math.max(Math.round(difficulty), 1), 5) - 1;
  const baseXp = REWARDS.baseXpByDifficulty[idx];
  const streakBonus = Math.min(REWARDS.streakBonusCap, REWARDS.streakBonusPerDay * Math.max(0, streakDays));
  let xp = baseXp * rewardMultiplier * (1 + streakBonus);
  if (partial) xp *= REWARDS.partialFraction;
  xp = Math.round(xp);
  return { xp, gold: Math.floor(xp / 2), baseXp, streakBonus };
}

export interface QuestStakePreview {
  kind: Stakes['kind'];
  /** Nominal loss; settlement caps xp/gold at the available balance. */
  amount: number;
}

/** One shared preview/settlement rule (D-064). Streak amount is days. */
export function questStake(input: {
  difficulty: number;
  rewardMultiplier: number;
  stakes: Stakes;
}): QuestStakePreview {
  const { stakes } = input;
  if (stakes.level <= 0 || stakes.kind === 'none') return { kind: 'none', amount: 0 };
  if (stakes.kind === 'streak') return { kind: 'streak', amount: stakes.level };
  const base = questReward({
    difficulty: input.difficulty,
    rewardMultiplier: input.rewardMultiplier,
    streakDays: 0,
  });
  const reward = stakes.kind === 'xp' ? base.xp : base.gold;
  return {
    kind: stakes.kind,
    amount: Math.max(1, Math.round(reward * STAKES.rewardFractionPerLevel * stakes.level)),
  };
}

/**
 * Streak update for a closed day. Showing up (even with zero quests) keeps the
 * chain alive; a fully missed day breaks it (agent.md 5.5 / 9.x).
 */
export function nextStreak(current: number, outcome: 'closed' | 'missed'): number {
  return outcome === 'closed' ? current + 1 : 0;
}

/** Bound the streak used for the bonus: days, capped. */
export function streakBonusDays(streak: number): number {
  return Math.min(streak, Math.floor(REWARDS.streakBonusCap / REWARDS.streakBonusPerDay));
}
