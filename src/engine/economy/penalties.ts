/**
 * Mode penalties (agent.md 11.5, 11.6).
 *
 *   Standard: no cut to banked totals; streak resets.
 *   Hard:     10% of banked xp + gold per missed day, capped at 25% per week.
 *   No Mercy: 20% per missed day, capped at 40% per week. If the cut exceeds
 *             the current level's xp, the level drops by at most 1 per batch
 *             and at most 1 per week, never below level 1.
 *
 * "Banked xp" is lifetime xp earned (`totalBankedXp`). Penalties cut that
 * pool; the amount above the current level's xp absorbs silently (Hard) or
 * drops a rank (No Mercy, once per batch, once per week).
 *
 * Shields (streak_shield consumable) absorb one missed day each, before any
 * cut is computed. An active override (sick, travel, exams, leave-me-alone)
 * suspends penalties entirely and consumes no shield.
 *
 * The weekly cap is tracked as a running fraction of banked wealth already
 * cut this ISO week; the caller persists `weeklyAppliedRatio` and
 * `rankDroppedThisWeek` and resets them at the week boundary.
 */
import { MODES } from '../constants';
import type { Mode } from '../types';

export interface PenaltyInput {
  mode: Mode;
  missedDays: number;
  level: number;
  /** XP accumulated inside the current level. */
  xpIntoLevel: number;
  /** Lifetime xp earned (the penalty pool). */
  totalBankedXp: number;
  gold: number;
  /** Streak shields available. */
  shields: number;
  /** An active override suspends everything. */
  overrideActive: boolean;
  /** Fraction of banked wealth already cut this week (0..cap). */
  weeklyAppliedRatio: number;
  /** Whether a rank slip was already applied this week. */
  rankDroppedThisWeek: boolean;
}

export interface PenaltyResult {
  /** Days the shields could not cover. */
  penalisedDays: number;
  shieldsUsed: number;
  shieldsLeft: number;
  xpLost: number;
  goldLost: number;
  xpIntoLevel: number;
  totalBankedXp: number;
  level: number;
  gold: number;
  rankDropped: boolean;
  weeklyAppliedRatio: number;
  /** True when the streak should reset (no override active). */
  streakForfeited: boolean;
  skipped: 'override' | null;
}

export function applyMissedDays(input: PenaltyInput): PenaltyResult {
  // Shields absorb whole days — including the streak break — before any cut.
  const shieldsUsed = input.overrideActive ? 0 : Math.min(input.shields, input.missedDays);
  const penalisedDays = Math.max(0, input.missedDays - shieldsUsed);
  const base: PenaltyResult = {
    penalisedDays: 0,
    shieldsUsed: 0,
    shieldsLeft: input.shields,
    xpLost: 0,
    goldLost: 0,
    xpIntoLevel: input.xpIntoLevel,
    totalBankedXp: input.totalBankedXp,
    level: input.level,
    gold: input.gold,
    rankDropped: false,
    weeklyAppliedRatio: input.weeklyAppliedRatio,
    streakForfeited: !input.overrideActive && penalisedDays > 0,
    skipped: input.overrideActive ? 'override' : null,
  };
  if (input.overrideActive || input.missedDays <= 0) return base;

  base.shieldsUsed = shieldsUsed;
  base.shieldsLeft = input.shields - shieldsUsed;
  base.penalisedDays = penalisedDays;

  const perDay = MODES.penaltyPerDay[input.mode];
  const cap = MODES.penaltyWeeklyCap[input.mode];

  // Integer basis points avoid float dust (0.1 * 3 !== 0.3).
  const toBp = (f: number) => Math.round(f * 10_000);
  const capBp = toBp(cap);
  const appliedBp = toBp(input.weeklyAppliedRatio);

  if (perDay > 0 && penalisedDays > 0) {
    const requestedBp = toBp(perDay) * penalisedDays;
    const ratioBp = Math.min(requestedBp, Math.max(0, capBp - appliedBp));
    base.weeklyAppliedRatio = (appliedBp + ratioBp) / 10_000;

    const rawXpCut = Math.floor((input.totalBankedXp * ratioBp) / 10_000);
    const rawGoldCut = Math.floor((input.gold * ratioBp) / 10_000);

    let level = input.level;
    let xpIntoLevel: number;
    let rankDropped = false;

    if (input.mode === 'no_mercy' && rawXpCut > input.xpIntoLevel) {
      // Wipe the level and drop at most one rank per batch/week.
      if (level > 1 && !input.rankDroppedThisWeek) {
        level -= 1;
        rankDropped = true;
        xpIntoLevel = 0;
      } else {
        xpIntoLevel = 0;
      }
    } else {
      xpIntoLevel = Math.max(0, input.xpIntoLevel - rawXpCut);
    }

    base.xpLost = rawXpCut;
    base.goldLost = rawGoldCut;
    base.xpIntoLevel = xpIntoLevel;
    base.totalBankedXp = Math.max(0, input.totalBankedXp - rawXpCut);
    base.level = level;
    base.gold = Math.max(0, input.gold - rawGoldCut);
    base.rankDropped = rankDropped;
  }

  return base;
}

/** Mode lock-in (agent.md 8): lowering Hard/No Mercy is locked for 7 days; raising is instant. */
export function canLowerMode(
  current: Mode,
  desired: Mode,
  modeLockedUntil: number | undefined,
  now: number,
): { allowed: boolean; reason?: 'locked' } {
  const rank: Record<Mode, number> = { standard: 0, hard: 1, no_mercy: 2 };
  if (rank[desired] >= rank[current]) return { allowed: true };
  if (current === 'standard') return { allowed: true };
  if (modeLockedUntil != null && now < modeLockedUntil) {
    return { allowed: false, reason: 'locked' };
  }
  return { allowed: true };
}

export function lockExpiryFor(now: number): number {
  return now + MODES.lockInDays * 24 * 60 * 60 * 1000;
}
