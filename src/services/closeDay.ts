/**
 * Closing the day (agent.md T5.8). One atomic transaction:
 *
 *   sweep expired quests → engine closeDay (rewards, rolls, streak, levels)
 *   → ledger writes → days row closed → open quests expired
 *
 * Rewards are paid exactly once, here — never per quest tap. Reopening a
 * closed day returns `alreadyClosed` with no side effects.
 */
import type { SqlDatabase } from '../data/db/driver';
import { DaysRepo } from '../data/repositories/days';
import { LedgerRepo } from '../data/repositories/ledger';
import { PlansRepo } from '../data/repositories/plans';
import { ProgressRepo } from '../data/repositories/progress';
import { closeDayTransaction } from '../data/transactions';
import { createEngine, type CloseDayQuest } from '../engine/facade';
import type { RollKind } from '../engine/economy/roll';
import { rankForLevel } from '../engine/economy/progression';
import { sweepExpiredQuests } from './questActions';
import { loadDayBoard, visibleQuests } from './gamePlan';
import { consumeXpBoost, xpBoostForDate } from './dayEffects';
import { announceRankUpIfNeeded } from './bigMoments';

export interface DebriefInput {
  mood?: string | null;
  note?: string | null;
}

export interface CloseDayResult {
  alreadyClosed: boolean;
  date: string;
  /** Quests counted for the day. */
  total: number;
  completed: number;
  partial: number;
  failed: number;
  xpEarned: number;
  goldEarned: number;
  keysEarned: number;
  xpLost: number;
  goldLost: number;
  streakLost: number;
  levelsGained: number;
  level: number;
  xpIntoLevel: number;
  streak: number;
  bestStreak: number;
  rolls: { questId: string; kind: RollKind }[];
  insight: string | null;
}

export function closeDayFor(
  db: SqlDatabase,
  date: string,
  opts: {
    debrief?: DebriefInput;
    now?: number;
    rng?: () => number;
    /** Background auto-run closes the day without the ceremony (15.3). */
    autoClosed?: boolean;
  } = {},
): CloseDayResult {
  const now = opts.now ?? Date.now();
  const days = new DaysRepo(db);
  const existing = days.getByDate(date);
  if (existing && (existing.state === 'closed' || existing.state === 'auto_closed')) {
    return {
      alreadyClosed: true,
      date,
      total: 0,
      completed: 0,
      partial: 0,
      failed: 0,
      xpEarned: 0,
      goldEarned: 0,
      keysEarned: 0,
      xpLost: 0,
      goldLost: 0,
      streakLost: 0,
      levelsGained: 0,
      level: new ProgressRepo(db).get().level,
      xpIntoLevel: new ProgressRepo(db).get().xpIntoLevel,
      streak: new ProgressRepo(db).get().streak,
      bestStreak: new ProgressRepo(db).get().bestStreak,
      rolls: [],
      insight: null,
    };
  }

  sweepExpiredQuests(db, now);

  const board = loadDayBoard(db, date);
  const xpBoost = xpBoostForDate(db, date);
  // Sealed quests that never revealed themselves are not part of the day's
  // tally — the player never had the chance to attempt them.
  const quests: CloseDayQuest[] = (board ? visibleQuests(board) : []).map((q) => ({
    questId: q.id,
    kind: q.kind,
    outcome: q.state === 'completed' ? 'completed' : q.state === 'partial' ? 'partial' : 'failed',
    difficulty: q.difficulty,
    // A used xp boost lifts this day's rewards once, at close (T7.5).
    rewardMultiplier: q.rewardMultiplier * xpBoost,
    stakeRewardMultiplier: q.rewardMultiplier,
    stakes: q.stakes,
    isBossFloor: q.isBoss,
  }));

  const progress = new ProgressRepo(db).get();
  const ledger = new LedgerRepo(db);
  const engine = createEngine({ now: () => now, ...(opts.rng ? { rng: opts.rng } : {}) });
  const {
    state,
    ledger: ledgerEntries,
    summary,
  } = engine.closeDay(
    {
      level: progress.level,
      xpIntoLevel: progress.xpIntoLevel,
      totalBankedXp: progress.totalBankedXp,
      streak: progress.streak,
      bestStreak: progress.bestStreak,
      shields: progress.shields,
      gold: ledger.balance('gold'),
      keys: ledger.balance('keys'),
      mode: progress.mode,
      weeklyPenaltyRatio: progress.weeklyPenaltyRatio,
      rankDroppedThisWeek: false,
      keyCounter: { questsSinceKey: progress.keyQuestsSinceKey },
      lastOpenedDate: progress.lastOpenedDate,
    },
    date,
    quests,
  );

  const tally = {
    total: quests.length,
    completed: quests.filter((q) => q.outcome === 'completed').length,
    partial: quests.filter((q) => q.outcome === 'partial').length,
    failed: quests.filter((q) => q.outcome === 'failed').length,
  };

  const plan = new PlansRepo(db).activeForDate(date);
  const debrief = opts.debrief;
  const debriefJson =
    debrief && (debrief.mood || debrief.note)
      ? JSON.stringify({ mood: debrief.mood ?? undefined, note: debrief.note ?? undefined })
      : undefined;

  closeDayTransaction(db, {
    localDate: date,
    state: opts.autoClosed ? 'auto_closed' : 'closed',
    closedAt: now,
    debriefJson,
    tallyJson: JSON.stringify(tally),
    ledger: ledgerEntries.map(({ id: _id, ...entry }) => ({
      ...entry,
      refType: entry.refType ?? 'quest',
    })),
    progressPatch: {
      level: state.level,
      xpIntoLevel: state.xpIntoLevel,
      totalBankedXp: state.totalBankedXp,
      streak: state.streak,
      bestStreak: state.bestStreak,
      keyQuestsSinceKey: state.keyCounter.questsSinceKey,
      rank: rankForLevel(state.level),
      lastOpenedDate: state.lastOpenedDate ?? date,
    },
    expirePlanId: plan?.id,
  });
  // Consumed after the close commits; a closed day can never pay twice.
  consumeXpBoost(db, date);
  announceRankUpIfNeeded(progress.level, state.level);

  return {
    alreadyClosed: false,
    date,
    ...tally,
    xpEarned: summary.xpEarned,
    goldEarned: summary.goldEarned,
    keysEarned: summary.keysEarned,
    xpLost: summary.xpLost,
    goldLost: summary.goldLost,
    streakLost: summary.streakLost,
    levelsGained: summary.levelsGained,
    level: state.level,
    xpIntoLevel: state.xpIntoLevel,
    streak: state.streak,
    bestStreak: state.bestStreak,
    rolls: summary.rolls,
    insight: board?.insight ?? null,
  };
}
