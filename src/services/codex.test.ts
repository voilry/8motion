import { freshTestDb } from '../data/testUtils';
import { CodexRepo, TitlesRepo } from '../data/repositories/world';
import { claimSetReward, defaultRewardTitle, listCodexSets } from './codex';

const NOW = 1_800_000_000_000;

function seed(db: ReturnType<typeof freshTestDb>) {
  const codex = new CodexRepo(db);
  codex.createSet({ id: 'set-1', name: 'Dawn Relics', theme: 'early light', size: 3, state: 'active' });
  codex.addItem({ id: 'c-1', setId: 'set-1', name: 'Pebble', rarity: 'common', flavor: 'A start.', hint: 'Begin.' });
  codex.addItem({ id: 'r-1', setId: 'set-1', name: 'Anklet', rarity: 'rare', flavor: 'Quick.' });
  codex.addItem({ id: 'h-1', setId: 'set-1', name: 'Secret', rarity: 'epic', flavor: 'Shh.', hidden: true });
  codex.createSet({ id: 'set-2', name: 'Next Chapter', theme: 'later', size: 2, state: 'locked' });
}

describe('codex', () => {
  it('shows locked non-hidden items as silhouettes and hides hidden entries until earned', () => {
    const db = freshTestDb();
    seed(db);
    const [set] = listCodexSets(db);
    expect(set!.items.map((i) => i.id).sort()).toEqual(['c-1', 'r-1']);
    expect(set!.fill).toBe(0);
    expect(set!.claimable).toBe(false);

    new CodexRepo(db).earnItem('h-1', NOW);
    const after = listCodexSets(db)[0]!;
    expect(after.items.map((i) => i.id).sort()).toEqual(['c-1', 'h-1', 'r-1']);
    expect(after.fill).toBeCloseTo(1 / 3);
  });

  it('locked sets stay out of the view until unlocked', () => {
    const db = freshTestDb();
    seed(db);
    expect(listCodexSets(db).map((s) => s.id)).toEqual(['set-1']);
  });

  it('claim grants the title once and unlocks the next set', () => {
    const db = freshTestDb();
    seed(db);
    const codex = new CodexRepo(db);
    codex.earnItem('c-1', NOW);
    codex.earnItem('r-1', NOW);
    codex.earnItem('h-1', NOW);
    codex.markSetCompleted('set-1');

    const view = listCodexSets(db)[0]!;
    expect(view.claimable).toBe(true);
    expect(view.rewardTitle).toBe(defaultRewardTitle('Dawn Relics'));

    const claim = claimSetReward(db, 'set-1', { now: NOW });
    expect(claim).toEqual({ title: 'Keeper of Dawn Relics', unlockedSet: 'Next Chapter' });
    expect(new TitlesRepo(db).list().map((t) => t.name)).toContain('Keeper of Dawn Relics');
    expect(new CodexRepo(db).sets().find((s) => s.id === 'set-2')!.state).toBe('active');

    // Second claim is a no-op; the title list stays deduplicated.
    expect(claimSetReward(db, 'set-1', { now: NOW + 1 })).toBeNull();
    expect(new TitlesRepo(db).list()).toHaveLength(1);
  });

  it('an incomplete or uncompleted set cannot be claimed', () => {
    const db = freshTestDb();
    seed(db);
    expect(claimSetReward(db, 'set-1')).toBeNull();
    expect(claimSetReward(db, 'missing')).toBeNull();
  });
});
