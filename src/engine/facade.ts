/**
 * Engine facade (agent.md 7.4, T2.21).
 *
 * One entry point wiring the pure modules together behind an injectable
 * clock and RNG. The facade owns no I/O: callers (Phase 3 repositories,
 * Phase 5 screens, Phase 4 orchestrator) persist what it returns.
 *
 * State it manages is deliberately narrow — everything else lives in the
 * databases and repositories. What lives here is what the economy and
 * machines need to stay consistent: level, xp, streak, wallet-ish counters,
 * weekly penalty accumulators.
 */
import type { Mode as ModeT, Stakes } from './types';
import { applyXp, nextStreak, questReward, questStake } from './economy/progression';
import { keysForCompletion, rollCompletion, type RollKind } from './economy/roll';
import { applyMissedDays, type PenaltyResult } from './economy/penalties';
import { reconcileMissedDays } from './day/machine';
import { TypedEventBus, type EngineEvents } from './events';
import { mulberry32 } from './rng';

export interface EngineState {
  level: number;
  xpIntoLevel: number;
  totalBankedXp: number;
  streak: number;
  bestStreak: number;
  shields: number;
  gold: number;
  keys: number;
  mode: ModeT;
  /** Fraction of banked wealth already cut by penalties this ISO week. */
  weeklyPenaltyRatio: number;
  rankDroppedThisWeek: boolean;
  keyCounter: { questsSinceKey: number };
  lastOpenedDate: string | null;
}

export function initialEngineState(overrides: Partial<EngineState> = {}): EngineState {
  return {
    level: 1,
    xpIntoLevel: 0,
    totalBankedXp: 0,
    streak: 0,
    bestStreak: 0,
    shields: 0,
    gold: 0,
    keys: 0,
    mode: 'standard',
    weeklyPenaltyRatio: 0,
    rankDroppedThisWeek: false,
    keyCounter: { questsSinceKey: 0 },
    lastOpenedDate: null,
    ...overrides,
  };
}

export interface LedgerEntry {
  id: string;
  at: number;
  currency: 'xp' | 'gold' | 'keys';
  amount: number;
  reason: string;
  refType: 'quest' | 'penalty';
  refId?: string;
}

export interface CloseDayQuest {
  questId: string;
  kind: string;
  outcome: 'completed' | 'partial' | 'failed';
  difficulty: number;
  rewardMultiplier: number;
  isBossFloor: boolean;
  /** Applied only for failed outcomes; completed/partial quests never pay stakes. */
  stakes?: Stakes;
  /** Base multiplier for stake previews (xp boosts do not inflate penalties). */
  stakeRewardMultiplier?: number;
}

export interface CloseDayResult {
  state: EngineState;
  ledger: LedgerEntry[];
  summary: {
    xpEarned: number;
    goldEarned: number;
    keysEarned: number;
    levelsGained: number;
    xpLost: number;
    goldLost: number;
    streakLost: number;
    rolls: Array<{ questId: string; kind: RollKind }>;
  };
}

export interface EngineDeps {
  now?: () => number;
  rng?: () => number;
  /** Injectable id factory for ledger rows (tests pass a counter). */
  idGen?: () => string;
}

export interface Engine {
  readonly events: TypedEventBus<EngineEvents>;
  closeDay(state: EngineState, day: string, quests: CloseDayQuest[]): CloseDayResult;
  /** Reconcile missed days against the last opened date. Returns dates that went unopened. */
  detectMissedDays(state: EngineState, today: string): string[];
  /** Apply penalty for missed days (override-aware) and advance the streak. */
  applyMissedDays(
    state: EngineState,
    missedDays: number,
    opts: { overrideActive: boolean },
  ): { state: EngineState; result: PenaltyResult };
}

export function createEngine(deps: EngineDeps = {}): Engine {
  const now = deps.now ?? (() => Date.now());
  const rng = deps.rng ?? mulberry32((Date.now() >>> 0) || 1);
  let counter = 0;
  const idGen = deps.idGen ?? (() => `led-${(counter += 1)}`);
  const events = new TypedEventBus<EngineEvents>();

  const closeDay: Engine['closeDay'] = (state, day, quests) => {
    const ledger: LedgerEntry[] = [];
    const rolls: Array<{ questId: string; kind: RollKind }> = [];
    const failedStakes: Array<{
      questId: string;
      preview: ReturnType<typeof questStake>;
    }> = [];
    let xpEarned = 0;
    let goldEarned = 0;
    let keysEarned = 0;
    let keyCounter = { ...state.keyCounter };
    const at = now();

    for (const q of quests) {
      if (q.outcome === 'failed') {
        events.emit('quest_failed', { questId: q.questId, kind: q.kind });
        if (q.stakes) {
          const preview = questStake({
            difficulty: q.difficulty,
            rewardMultiplier: q.stakeRewardMultiplier ?? q.rewardMultiplier,
            stakes: q.stakes,
          });
          if (preview.amount > 0) failedStakes.push({ questId: q.questId, preview });
        }
        continue;
      }

      const partial = q.outcome === 'partial';
      const reward = questReward({
        difficulty: q.difficulty,
        rewardMultiplier: q.rewardMultiplier,
        streakDays: state.streak + 1, // this close extends the streak
        partial,
      });

      let bonusXp = 0;
      let bonusGold = 0;
      let rolledKeys = 0;
      let roll: RollKind = 'normal';
      if (!partial) {
        const rolled = rollCompletion(rng, reward.xp, reward.gold);
        roll = rolled.kind;
        bonusXp = rolled.bonusXp;
        bonusGold = rolled.bonusGold;
        rolledKeys = rolled.keys;
        rolls.push({ questId: q.questId, kind: roll });
      }

      const xp = reward.xp + bonusXp;
      const gold = reward.gold + bonusGold;

      // Keys: boss floor +1, every 3 completions +1 (counter carries),
      // plus whatever the roll awarded. Partial completions earn nothing.
      const keyAward = !partial
        ? keysForCompletion(keyCounter, { isBossFloor: q.isBossFloor })
        : { keys: 0, counters: keyCounter };
      keyCounter = keyAward.counters;
      const keys = keyAward.keys + rolledKeys;

      xpEarned += xp;
      goldEarned += gold;
      keysEarned += keys;

      ledger.push({ id: idGen(), at, currency: 'xp', amount: xp, reason: partial ? 'quest_partial' : 'quest_reward', refType: 'quest', refId: q.questId });
      if (gold > 0) {
        ledger.push({ id: idGen(), at, currency: 'gold', amount: gold, reason: partial ? 'quest_partial' : 'quest_reward', refType: 'quest', refId: q.questId });
      }
      if (keys > 0) {
        ledger.push({ id: idGen(), at, currency: 'keys', amount: keys, reason: 'quest_keys', refType: 'quest', refId: q.questId });
      }

      if (partial) {
        events.emit('quest_partial', { questId: q.questId, kind: q.kind, xp, gold });
      } else {
        events.emit('quest_completed', { questId: q.questId, kind: q.kind, xp, gold, roll, keys });
      }
    }

    // Stakes are settled after gross rewards so the day's earnings can cover
    // its losses. Xp/gold losses never exceed the available balance; previews
    // remain nominal and the close reports the actual applied amount.
    let bankedXp = state.totalBankedXp + xpEarned;
    let goldBalance = state.gold + goldEarned;
    let xpLost = 0;
    let goldLost = 0;
    let streakStake = 0;
    for (const { questId, preview } of failedStakes) {
      if (preview.kind === 'streak') {
        streakStake += preview.amount;
        continue;
      }
      if (preview.kind !== 'xp' && preview.kind !== 'gold') continue;
      const available = preview.kind === 'xp' ? bankedXp : goldBalance;
      const applied = Math.min(preview.amount, Math.max(0, available));
      if (applied <= 0) continue;
      if (preview.kind === 'xp') {
        bankedXp -= applied;
        xpLost += applied;
      } else {
        goldBalance -= applied;
        goldLost += applied;
      }
      ledger.push({
        id: idGen(),
        at,
        currency: preview.kind,
        amount: -applied,
        reason: 'quest_stake',
        refType: 'quest',
        refId: questId,
      });
    }

    const closedStreak = nextStreak(state.streak, 'closed');
    const streakLost = Math.min(closedStreak, streakStake);
    const streak = closedStreak - streakLost;
    const leveled = applyXp(
      { level: state.level, xpIntoLevel: state.xpIntoLevel },
      xpEarned,
    );

    if (leveled.levelsGained > 0) {
      events.emit('level_up', { from: state.level, to: leveled.level });
    }
    events.emit('streak_extended', { streak });
    events.emit('day_closed', {
      day,
      completed: quests.filter((q) => q.outcome === 'completed').length,
      partial: quests.filter((q) => q.outcome === 'partial').length,
      xpEarned,
      goldEarned,
      keysEarned,
      streak,
    });

    return {
      state: {
        ...state,
        level: leveled.level,
        xpIntoLevel: leveled.xpIntoLevel,
        totalBankedXp: bankedXp,
        gold: goldBalance,
        keys: state.keys + keysEarned,
        streak,
        bestStreak: Math.max(state.bestStreak, streak),
        keyCounter,
        lastOpenedDate: day,
      },
      ledger,
      summary: {
        xpEarned,
        goldEarned,
        keysEarned,
        levelsGained: leveled.levelsGained,
        xpLost,
        goldLost,
        streakLost,
        rolls,
      },
    };
  };

  const detectMissedDays: Engine['detectMissedDays'] = (state, today) =>
    reconcileMissedDays(state.lastOpenedDate, today).missedDates;

  const applyMissed = (
    state: EngineState,
    missedDays: number,
    opts: { overrideActive: boolean },
  ) => {
    const result = applyMissedDays({
      mode: state.mode,
      missedDays,
      level: state.level,
      xpIntoLevel: state.xpIntoLevel,
      totalBankedXp: state.totalBankedXp,
      gold: state.gold,
      shields: state.shields,
      overrideActive: opts.overrideActive,
      weeklyAppliedRatio: state.weeklyPenaltyRatio,
      rankDroppedThisWeek: state.rankDroppedThisWeek,
    });

    const next: EngineState = {
      ...state,
      level: result.level,
      xpIntoLevel: result.xpIntoLevel,
      totalBankedXp: result.totalBankedXp,
      gold: result.gold,
      shields: result.shieldsLeft,
      weeklyPenaltyRatio: result.weeklyAppliedRatio,
      rankDroppedThisWeek: state.rankDroppedThisWeek || result.rankDropped,
      streak: result.streakForfeited ? 0 : state.streak,
      bestStreak: state.bestStreak,
    };

    if (missedDays > 0) {
      events.emit('missed_days_applied', {
        dates: [], // filled by the caller that knows the dates
        xpLost: result.xpLost,
        goldLost: result.goldLost,
        rankDropped: result.rankDropped,
      });
    }

    return { state: next, result };
  };

  return {
    events,
    closeDay,
    detectMissedDays,
    applyMissedDays: applyMissed,
  };
}
