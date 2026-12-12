/**
 * Dungeon machine (agent.md 9.3).
 *
 *   locked ─reveal─▶ discovered ─open─▶ open ─enter─▶ entered
 *     │               │                 │              │  │
 *     │               │                 │              │  └─floor_cleared─▶ floor_cleared
 *     │               │                 │              │                   │
 *     │               │                 │              │  (all regular floors done)
 *     │               │                 │              └───────────────────┤
 *     ▼               ▼                 ▼                                  ▼
 *   collapsed      collapsed         collapsed                          boss ─boss_cleared─▶ cleared
 *
 *   entered | floor_cleared | boss ──abandon──▶ abandoned
 *   any non-terminal state ──window_over(when end passes)──▶ collapsed
 *
 * Reward/penalty consequences of cleared vs collapsed live in the economy
 * layer (mode-dependent), not here.
 */
import type { DungeonState } from '../types';

export type DungeonEventType =
  | 'reveal'       // locked -> discovered (plan revealed)
  | 'open'         // discovered -> open (entry conditions met / window starts)
  | 'enter'        // open -> entered (user starts the first floor)
  | 'floor_cleared'
  | 'boss_reached' // all non-boss floors done
  | 'boss_cleared' // boss floor done
  | 'abandon'      // user gives up mid-run
  | 'window_over'; // window elapsed without clearing

export class IllegalDungeonTransition extends Error {
  constructor(
    public readonly from: DungeonState,
    public readonly event: DungeonEventType,
  ) {
    super(`Illegal dungeon transition: ${from} + ${event}`);
    this.name = 'IllegalDungeonTransition';
  }
}

const TRANSITIONS: Readonly<Record<DungeonState, Partial<Record<DungeonEventType, DungeonState>>>> = {
  locked: { reveal: 'discovered', window_over: 'collapsed' },
  discovered: { open: 'open', window_over: 'collapsed' },
  open: { enter: 'entered', window_over: 'collapsed' },
  entered: { floor_cleared: 'floor_cleared', boss_reached: 'boss', abandon: 'abandoned', window_over: 'collapsed' },
  floor_cleared: { floor_cleared: 'floor_cleared', boss_reached: 'boss', abandon: 'abandoned', window_over: 'collapsed' },
  boss: { boss_cleared: 'cleared', abandon: 'abandoned', window_over: 'collapsed' },
  cleared: {},
  collapsed: {},
  abandoned: {},
};

export function transitionDungeon(state: DungeonState, event: DungeonEventType): DungeonState {
  const next = TRANSITIONS[state][event];
  if (!next) throw new IllegalDungeonTransition(state, event);
  return next;
}

export function canTransitionDungeon(state: DungeonState, event: DungeonEventType): boolean {
  return TRANSITIONS[state][event] !== undefined;
}

/** Dungeon failure consequences are mode-dependent (11.6) — this only names them. */
export type DungeonFailure = 'reopen_smaller' | 'rank_cost';

export function dungeonFailureOutcome(mode: 'standard' | 'hard' | 'no_mercy'): DungeonFailure {
  return mode === 'standard' ? 'reopen_smaller' : 'rank_cost';
}
