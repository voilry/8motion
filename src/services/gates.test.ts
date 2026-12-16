import { freshTestDb } from '../data/testUtils';
import { LedgerRepo } from '../data/repositories/ledger';
import { GateRepo } from '../data/repositories/economy';
import { CodexRepo } from '../data/repositories/world';
import { GATES } from '../engine/constants';
import {
  GateError,
  activeSet,
  gateOdds,
  gateStatus,
  pullGate,
  shardPick,
  shardPickCandidates,
} from './gates';

const NOW = 1_800_000_000_000;

function seedSet(db: ReturnType<typeof freshTestDb>) {
  const codex = new CodexRepo(db);
  codex.createSet({ id: 'set-1', name: 'Dawn Relics', theme: 'early light', size: 4, state: 'active' });
  codex.addItem({ id: 'c-1', setId: 'set-1', name: 'Pebble', rarity: 'common', flavor: 'A start.' });
  codex.addItem({ id: 'c-2', setId: 'set-1', name: 'Shell', rarity: 'common', flavor: 'Kept.' });
  codex.addItem({ id: 'r-1', setId: 'set-1', name: 'Anklet', rarity: 'rare', flavor: 'Quick.' });
  codex.addItem({ id: 'l-1', setId: 'set-1', name: 'First Dawn', rarity: 'legendary', flavor: '6am.', hidden: true });
}

function grantKeys(db: ReturnType<typeof freshTestDb>, keys: number) {
  new LedgerRepo(db).add({ at: NOW, currency: 'keys', amount: keys, reason: 'test' });
}

describe('gates', () => {
  it('refuses a pull without enough keys and writes nothing', () => {
    const db = freshTestDb();
    seedSet(db);
    expect(() => pullGate(db, { now: NOW, rng: () => 0 })).toThrow(GateError);
    expect(new GateRepo(db).get().pullsTotal).toBe(0);
    expect(new LedgerRepo(db).balance('keys')).toBe(0);
  });

  it('pays keys, earns an unearned item and persists pity atomically', () => {
    const db = freshTestDb();
    seedSet(db);
    grantKeys(db, 3);
    const result = pullGate(db, { now: NOW, rng: () => 0.1 });

    expect(result.rarity).toBe('common');
    expect(result.duplicate).toBe(false);
    expect(new LedgerRepo(db).balance('keys')).toBe(0);
    expect(new GateRepo(db).get().pullsTotal).toBe(1);
    expect(new CodexRepo(db).items('set-1').find((i) => i.id === result.item.id)?.earned_at).toBe(NOW);
  });

  it('converts duplicates into shards and never double-earns', () => {
    const db = freshTestDb();
    const codex = new CodexRepo(db);
    seedSet(db);
    // Only one common remains; the other is already held.
    codex.earnItem('c-1', NOW - 1000);
    codex.earnItem('c-2', NOW - 1000);
    codex.earnItem('r-1', NOW - 1000);
    grantKeys(db, 6);

    const first = pullGate(db, { now: NOW, rng: () => 0.1 });
    expect(first.duplicate).toBe(true);
    expect(first.shardsAwarded).toBe(GATES.shardsPerDuplicate.common);
    expect(new LedgerRepo(db).balance('shards')).toBe(GATES.shardsPerDuplicate.common);
    expect(new LedgerRepo(db).balance('keys')).toBe(3);
  });

  it('walks down to a stocked rarity instead of wasting the pull', () => {
    const db = freshTestDb();
    seedSet(db);
    grantKeys(db, 3);
    // rng 0.999 → legendary tier; the set has exactly one legendary.
    const result = pullGate(db, { now: NOW, rng: () => 0.999 });
    expect(result.item.id).toBe('l-1');
    expect(result.duplicate).toBe(false);
  });

  it('pity guarantees a rare-or-better by the tenth pull', () => {
    const db = freshTestDb();
    seedSet(db);
    grantKeys(db, 30);
    const outcomes: string[] = [];
    for (let i = 0; i < 10; i += 1) {
      const result = pullGate(db, { now: NOW + i, rng: () => 0.1 });
      outcomes.push(result.rarity);
    }
    const last = outcomes[9]!;
    expect(['rare', 'epic', 'legendary']).toContain(last);
    expect(gateStatus(db).pity.pityRare).toBe(0);
  });

  it('completes the set when the last slot fills', () => {
    const db = freshTestDb();
    const codex = new CodexRepo(db);
    codex.createSet({ id: 'set-1', name: 'Pair', theme: 'two', size: 1, state: 'active' });
    codex.addItem({ id: 'c-1', setId: 'set-1', name: 'One', rarity: 'common', flavor: '' });
    grantKeys(db, 3);
    const result = pullGate(db, { now: NOW, rng: () => 0.1 });
    expect(result.setCompleted).toBe(true);
    expect(codex.sets()[0]!.state).toBe('completed');
    expect(activeSet(db)).toBeNull();
    grantKeys(db, 3);
    expect(() => pullGate(db, { now: NOW, rng: () => 0.1 })).toThrow('no_active_set');
  });

  it('shard pick spends shards and earns exactly the chosen item', () => {
    const db = freshTestDb();
    seedSet(db);
    grantKeys(db, 3);
    new LedgerRepo(db).add({ at: NOW, currency: 'shards', amount: 100, reason: 'test' });

    const candidates = shardPickCandidates(db);
    expect(candidates.map((c) => c.id).sort()).toEqual(['l-1', 'r-1']);

    const result = shardPick(db, 'legendary', 'l-1', { now: NOW });
    expect(result.shardsLeft).toBe(100 - GATES.shopCost.legendary);
    expect(result.item.earned).toBe(true);
    expect(() => shardPick(db, 'legendary', 'l-1', { now: NOW })).toThrow('nothing_to_pick');
  });

  it('shard pick rejects insufficient shards and common-rarity items', () => {
    const db = freshTestDb();
    seedSet(db);
    expect(() => shardPick(db, 'rare', 'r-1', { now: NOW })).toThrow('insufficient_shards');
    new LedgerRepo(db).add({ at: NOW, currency: 'shards', amount: 100, reason: 'test' });
    expect(() => shardPick(db, 'rare', 'c-1', { now: NOW })).toThrow('nothing_to_pick');
  });

  it('odds sheet mirrors the engine constants', () => {
    const odds = gateOdds();
    expect(odds).toHaveLength(4);
    expect(odds.reduce((a, o) => a + o.chance, 0)).toBeCloseTo(1);
    expect(odds.find((o) => o.rarity === 'legendary')?.pityAt).toBe(GATES.pityLegendaryAt);
    expect(gateOdds().find((o) => o.rarity === 'common')?.pityAt).toBeNull();
  });
});
