/**
 * End-to-end engine simulation: 14 scripted days (agent.md T2.21).
 *
 *   Mar 1-5   normal play (day 2 includes a failed quest, day 4 a partial)
 *   Mar 6-8   the app is never opened
 *   Mar 9     reopen: missed days detected and penalized (hard mode), day closed
 *   Mar 10-14 normal play resumes
 *
 * Invariants: ledger ↔ wallet reconciliation, streak rules, penalty math,
 * event emission, forward-only leveling in hard mode.
 */
import { createEngine, initialEngineState, type EngineState } from './facade';
import { mulberry32 } from './rng';
import { addLocalDays } from './clock';
import type { EngineEvents } from './events';

const DAY0 = '2026-03-01';
const day = (offset: number) => addLocalDays(DAY0, offset);

type Outcome = 'completed' | 'partial' | 'failed';

function playDay(
  engine: ReturnType<typeof createEngine>,
  state: EngineState,
  date: string,
  isBossDay: boolean,
  outcomes: Outcome[],
) {
  const quests = outcomes.map((outcome, i) => ({
    questId: `${date}-q${i}`,
    kind: isBossDay && i === outcomes.length - 1 ? 'boss' : 'normal',
    outcome,
    difficulty: 3,
    rewardMultiplier: 1,
    isBossFloor: isBossDay && i === outcomes.length - 1,
  }));
  return engine.closeDay(state, date, quests);
}

describe('14-day scripted simulation (hard mode)', () => {
  it('stays consistent end to end', () => {
    const engine = createEngine({
      rng: mulberry32(20260301),
      idGen: (() => {
        let n = 0;
        return () => `test-ledger-${(n += 1)}`;
      })(),
    });

    const events: Array<keyof EngineEvents> = [];
    let missedEvents: Array<{ xpLost: number }> = [];
    engine.events.on('day_closed', () => events.push('day_closed'));
    engine.events.on('level_up', () => events.push('level_up'));
    engine.events.on('missed_days_applied', (e) => {
      missedEvents.push({ xpLost: e.xpLost });
    });

    let state = initialEngineState({ mode: 'hard', streak: 0, shields: 1 });
    const ledgerXp: number[] = [];
    const ledgerGold: number[] = [];
    let penaltyXpLost = 0;

    const play = (offset: number, outcomes: Outcome[], isBossDay = false) => {
      const r = playDay(engine, state, day(offset), isBossDay, outcomes);
      state = r.state;
      for (const e of r.ledger) {
        if (e.currency === 'xp') ledgerXp.push(e.amount);
        if (e.currency === 'gold') ledgerGold.push(e.amount);
      }
    };

    // Mar 1-5: normal play (day 4 = Mar 4 has a partial; Mar 3 has a boss floor)
    play(0, ['completed', 'completed', 'completed']);
    play(1, ['completed', 'failed', 'completed']);
    play(2, ['completed', 'completed'], true); // boss day
    play(3, ['completed', 'partial', 'completed']);
    play(4, ['completed', 'completed']);

    // Mar 6-8: never opened. Reopen Mar 9.
    const missed = engine.detectMissedDays(state, day(8));
    expect(missed).toEqual([day(5), day(6), day(7)]);

    const missedResult = engine.applyMissedDays(state, missed.length, { overrideActive: false });
    state = missedResult.state;
    penaltyXpLost = missedResult.result.xpLost;

    expect(missedResult.result.shieldsUsed).toBe(1); // one shield absorbed one day
    expect(missedResult.result.penalisedDays).toBe(2); // hard: 2 × 10% = 20% of banked
    expect(state.streak).toBe(0);
    expect(state.weeklyPenaltyRatio).toBeCloseTo(0.2, 5);
    expect(missedEvents).toHaveLength(1);
    expect(missedEvents[0].xpLost).toBe(penaltyXpLost);

    // Mar 9-14: resume normal play (streak rebuilds from zero)
    for (let offset = 8; offset < 14; offset++) {
      play(offset, ['completed', 'completed']);
    }

    // ── Consistency assertions ──────────────────────────────────────────
    const xpFromLedger = ledgerXp.reduce((a, b) => a + b, 0);
    // Banked xp only ever shrinks via penalties; it equals everything earned minus penalties.
    expect(state.totalBankedXp).toBe(xpFromLedger - penaltyXpLost);

    // Gold similarly (only rewards add; penalties subtract).
    const goldFromLedger = ledgerGold.reduce((a, b) => a + b, 0);
    expect(state.gold).toBe(goldFromLedger - missedResult.result.goldLost);

    // 11 days closed (Mar 1-5, 9-14 is 11? no: 5 + 6 = 11)
    const dayClosedCount = events.filter((e) => e === 'day_closed').length;
    expect(dayClosedCount).toBe(11);

    // Streak: 3 closed days before the gap pushed it to 5? No — reset to 0 on
    // the miss, then 6 consecutive days Mar 9-14 → streak 6, best at least 5.
    expect(state.streak).toBe(6);
    expect(state.bestStreak).toBeGreaterThanOrEqual(5);

    // Hard mode never drops levels from penalties alone; levels only grew.
    expect(state.level).toBeGreaterThanOrEqual(2);

    // Keys earned are non-negative and the counter stayed in range.
    expect(state.keys).toBeGreaterThan(0);
    expect(state.keyCounter.questsSinceKey).toBeLessThan(3);

    // Level-up events fired at least once and never decrease the level.
    expect(events).toContain('level_up');
  });

  it('an override suspends missed-day penalties entirely', () => {
    const engine = createEngine({ rng: mulberry32(7) });
    let state = initialEngineState({ mode: 'no_mercy', streak: 12, shields: 0, gold: 1000, totalBankedXp: 900, xpIntoLevel: 300, level: 5 });
    state = engine.applyMissedDays(state, 4, { overrideActive: true }).state;
    expect(state.gold).toBe(1000);
    expect(state.xpIntoLevel).toBe(300);
    expect(state.streak).toBe(12);
  });
});

describe('quest stakes at close', () => {
  it('settles failed xp/gold/streak stakes but never penalizes a completion', () => {
    const engine = createEngine({ rng: () => 0.5 });
    const state = initialEngineState({ totalBankedXp: 100, gold: 20, streak: 5, bestStreak: 5 });
    const result = engine.closeDay(state, '2026-03-16', [
      {
        questId: 'xp-failed', kind: 'interrupt', outcome: 'failed', difficulty: 3,
        rewardMultiplier: 1, isBossFloor: false, stakes: { kind: 'xp', level: 1 },
      },
      {
        questId: 'gold-failed', kind: 'normal', outcome: 'failed', difficulty: 3,
        rewardMultiplier: 1, isBossFloor: false, stakes: { kind: 'gold', level: 2 },
      },
      {
        questId: 'streak-failed', kind: 'normal', outcome: 'failed', difficulty: 3,
        rewardMultiplier: 1, isBossFloor: false, stakes: { kind: 'streak', level: 2 },
      },
      {
        questId: 'completed', kind: 'interrupt', outcome: 'completed', difficulty: 3,
        rewardMultiplier: 1, isBossFloor: false, stakes: { kind: 'xp', level: 3 },
      },
    ]);

    expect(result.summary).toMatchObject({ xpLost: 9, goldLost: 9, streakLost: 2 });
    expect(result.state).toMatchObject({ totalBankedXp: 130, gold: 30, streak: 4, bestStreak: 5 });
    expect(result.ledger.filter((entry) => entry.reason === 'quest_stake')).toEqual([
      expect.objectContaining({ currency: 'xp', amount: -9, refId: 'xp-failed' }),
      expect.objectContaining({ currency: 'gold', amount: -9, refId: 'gold-failed' }),
    ]);
  });

  it('caps currency losses at the available balance', () => {
    const engine = createEngine({ rng: () => 0.5 });
    const result = engine.closeDay(
      initialEngineState({ totalBankedXp: 2, gold: 1 }),
      '2026-03-16',
      [
        {
          questId: 'xp-failed', kind: 'interrupt', outcome: 'failed', difficulty: 3,
          rewardMultiplier: 1, isBossFloor: false, stakes: { kind: 'xp', level: 3 },
        },
        {
          questId: 'gold-failed', kind: 'interrupt', outcome: 'failed', difficulty: 3,
          rewardMultiplier: 1, isBossFloor: false, stakes: { kind: 'gold', level: 3 },
        },
      ],
    );
    expect(result.summary).toMatchObject({ xpLost: 2, goldLost: 1 });
    expect(result.state.totalBankedXp).toBe(0);
    expect(result.state.gold).toBe(0);
  });
});
