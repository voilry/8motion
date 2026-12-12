import {
  canTransitionDungeon,
  dungeonFailureOutcome,
  transitionDungeon,
  IllegalDungeonTransition,
  type DungeonEventType,
} from './machine';
import type { DungeonState } from '../types';

const ALL_STATES: DungeonState[] = [
  'locked', 'discovered', 'open', 'entered', 'floor_cleared', 'boss',
  'cleared', 'collapsed', 'abandoned',
];

const LEGAL: Array<[DungeonState, DungeonEventType, DungeonState]> = [
  ['locked', 'reveal', 'discovered'],
  ['locked', 'window_over', 'collapsed'],
  ['discovered', 'open', 'open'],
  ['discovered', 'window_over', 'collapsed'],
  ['open', 'enter', 'entered'],
  ['open', 'window_over', 'collapsed'],
  ['entered', 'floor_cleared', 'floor_cleared'],
  ['entered', 'boss_reached', 'boss'],
  ['entered', 'abandon', 'abandoned'],
  ['entered', 'window_over', 'collapsed'],
  ['floor_cleared', 'floor_cleared', 'floor_cleared'],
  ['floor_cleared', 'boss_reached', 'boss'],
  ['floor_cleared', 'abandon', 'abandoned'],
  ['floor_cleared', 'window_over', 'collapsed'],
  ['boss', 'boss_cleared', 'cleared'],
  ['boss', 'abandon', 'abandoned'],
  ['boss', 'window_over', 'collapsed'],
];

describe('transitionDungeon', () => {
  it.each(LEGAL)('%s + %s -> %s', (from, event, to) => {
    expect(transitionDungeon(from, event)).toBe(to);
    expect(canTransitionDungeon(from, event)).toBe(true);
  });

  it('rejects every other combination', () => {
    const legalSet = new Set(LEGAL.map(([f, e]) => `${f}:${e}`));
    const events: DungeonEventType[] = [
      'reveal', 'open', 'enter', 'floor_cleared', 'boss_reached', 'boss_cleared', 'abandon', 'window_over',
    ];
    for (const from of ALL_STATES) {
      for (const event of events) {
        if (legalSet.has(`${from}:${event}`)) continue;
        expect(() => transitionDungeon(from, event)).toThrow(IllegalDungeonTransition);
      }
    }
  });

  it('terminal states accept nothing', () => {
    for (const s of ['cleared', 'collapsed', 'abandoned'] as const) {
      for (const e of ['reveal', 'open', 'enter', 'floor_cleared', 'boss_reached', 'boss_cleared', 'abandon', 'window_over'] as const) {
        expect(canTransitionDungeon(s, e)).toBe(false);
      }
    }
  });
});

describe('dungeonFailureOutcome', () => {
  it('maps modes to consequences', () => {
    expect(dungeonFailureOutcome('standard')).toBe('reopen_smaller');
    expect(dungeonFailureOutcome('hard')).toBe('rank_cost');
    expect(dungeonFailureOutcome('no_mercy')).toBe('rank_cost');
  });
});
