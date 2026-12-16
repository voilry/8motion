/**
 * Codex (T7.4, design 15.9, plan.md 9.4).
 *
 * Sets fill by earning items — through gates, achievements or the shard
 * pick. A completed set can be claimed once: the claim grants its title
 * (code-owned default when the plan named none) and unlocks the next
 * locked set, because a new set unlocks only after the last is finished.
 * Hidden items are absent from the view until earned.
 */
import type { SqlDatabase } from '../data/db/driver';
import { withTransaction } from '../data/db/driver';
import { CodexRepo, TitlesRepo, type CodexSetRow } from '../data/repositories/world';
import { deterministicId } from '../engine/rng';
import { announceTitleUnlock } from './bigMoments';
import type { Rarity } from '../engine/types';

export interface CodexItemView {
  id: string;
  name: string;
  rarity: Rarity;
  flavor: string;
  hint: string | null;
  earned: boolean;
  earnedAt: number | null;
}

export interface CodexSetView {
  id: string;
  name: string;
  theme: string;
  state: 'locked' | 'active' | 'completed';
  /** Items visible in the grid: earned ones plus non-hidden locked ones. */
  items: CodexItemView[];
  earnedCount: number;
  totalVisible: number;
  /** 0..1 fill of the set's shape (earned / all slots, hidden included). */
  fill: number;
  claimable: boolean;
  claimed: boolean;
  rewardTitle: string;
}

interface RewardJson {
  title?: string;
  claimedAt?: number;
}

function parseReward(json: string | null): RewardJson {
  if (!json) return {};
  try {
    const value = JSON.parse(json) as RewardJson;
    return typeof value === 'object' && value ? value : {};
  } catch {
    return {};
  }
}

export function defaultRewardTitle(setName: string): string {
  return `Keeper of ${setName}`;
}

export function codexSetView(db: SqlDatabase, set: CodexSetRow): CodexSetView {
  const rows = db.all<{
    id: string;
    name: string;
    rarity: string;
    flavor: string;
    hint: string | null;
    hidden: number;
    earned_at: number | null;
  }>(
    `SELECT id, name, rarity, flavor, hint, hidden, earned_at
     FROM codex_items WHERE set_id = ? ORDER BY earned_at IS NULL, id`,
    [set.id],
  );
  const reward = parseReward(set.completion_reward_json);
  const earnedCount = rows.filter((r) => r.earned_at != null).length;
  const items = rows
    .filter((r) => r.hidden === 0 || r.earned_at != null)
    .map((r) => ({
      id: r.id,
      name: r.name,
      rarity: r.rarity as Rarity,
      flavor: r.flavor,
      hint: r.hint,
      earned: r.earned_at != null,
      earnedAt: r.earned_at,
    }));
  return {
    id: set.id,
    name: set.name,
    theme: set.theme,
    state: set.state,
    items,
    earnedCount,
    totalVisible: items.length,
    fill: rows.length === 0 ? 0 : earnedCount / rows.length,
    claimable: set.state === 'completed' && reward.claimedAt == null,
    claimed: reward.claimedAt != null,
    rewardTitle: reward.title ?? defaultRewardTitle(set.name),
  };
}

export function listCodexSets(db: SqlDatabase): CodexSetView[] {
  return new CodexRepo(db)
    .sets()
    .filter((s) => s.state !== 'locked')
    .map((s) => codexSetView(db, s));
}

export interface ClaimResult {
  title: string;
  /** The set unlocked by finishing this one, if any was waiting. */
  unlockedSet: string | null;
}

/** Claim a completed set exactly once; second claims return null. */
export function claimSetReward(
  db: SqlDatabase,
  setId: string,
  opts: { now?: number } = {},
): ClaimResult | null {
  const now = opts.now ?? Date.now();
  const row = db.first<CodexSetRow>('SELECT * FROM codex_sets WHERE id = ?', [setId]);
  if (!row || row.state !== 'completed') return null;
  const reward = parseReward(row.completion_reward_json);
  if (reward.claimedAt != null) return null;

  return withTransaction(db, () => {
    const title = reward.title ?? defaultRewardTitle(row.name);
    new TitlesRepo(db).grant({
      id: deterministicId('title', setId, title),
      name: title,
      description: `Completed the ${row.name} set.`,
      evidence: `Every entry in ${row.name} earned.`,
    });
    db.run('UPDATE codex_sets SET completion_reward_json = ? WHERE id = ?', [
      JSON.stringify({ ...reward, title, claimedAt: now }),
      setId,
    ]);
    // A new set unlocks only after the last is finished (plan.md 9.4).
    const next = db.first<{ id: string; name: string }>(
      `SELECT id, name FROM codex_sets WHERE state = 'locked' ORDER BY name LIMIT 1`,
    );
    if (next) {
      db.run(`UPDATE codex_sets SET state = 'active' WHERE id = ?`, [next.id]);
    }
    announceTitleUnlock(title);
    return { title, unlockedSet: next?.name ?? null };
  });
}
