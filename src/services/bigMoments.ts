/**
 * Big moments (T7.7, design 8.5): rank-up, title unlock, dungeon cleared,
 * boss clear, class change. Detection lives in the services that cause the
 * change; the root layout renders each through the three-beat Moment, which
 * is skippable and honors reduced motion.
 *
 * Announcements queue in memory so a moment fired before the layout
 * subscribes (e.g. during boot reconciliation) is not lost.
 */
import type { SqlDatabase } from '../data/db/driver';
import { rankForLevel } from '../engine/economy/progression';
import { colors } from '../theme/colors';

export type BigMomentKind =
  | 'rank_up'
  | 'title_unlock'
  | 'dungeon_cleared'
  | 'boss_clear'
  | 'class_change';

export interface BigMoment {
  id: number;
  kind: BigMomentKind;
  title: string;
  body: string | null;
  intensity: 'small' | 'medium' | 'large';
  color: string;
}

type Listener = (moment: BigMoment) => void;

const queue: BigMoment[] = [];
const listeners = new Set<Listener>();
let nextId = 1;

export function announceMoment(input: Omit<BigMoment, 'id'>): BigMoment {
  const moment = { ...input, id: nextId++ };
  queue.push(moment);
  for (const listener of listeners) listener(moment);
  return moment;
}

export function subscribeBigMoments(listener: Listener): () => void {
  listeners.add(listener);
  // Replay anything announced before this subscriber mounted.
  for (const moment of queue) listener(moment);
  return () => {
    listeners.delete(listener);
  };
}

/** Remove a rendered moment from the queue. */
export function dismissBigMoment(id: number): void {
  const index = queue.findIndex((m) => m.id === id);
  if (index >= 0) queue.splice(index, 1);
}

/** Test hook: pending moments and a clean slate. */
export function pendingBigMoments(): BigMoment[] {
  return [...queue];
}

export function resetBigMoments(): void {
  queue.length = 0;
  listeners.clear();
}

/** Rank-up detection around a close: call with the level before and after. */
export function announceRankUpIfNeeded(levelBefore: number, levelAfter: number): void {
  const before = rankForLevel(levelBefore);
  const after = rankForLevel(levelAfter);
  if (before === after) return;
  announceMoment({
    kind: 'rank_up',
    title: `Rank ${after}`,
    body: `Level ${levelAfter}. The Core takes a new form.`,
    intensity: 'large',
    color: colors.ember,
  });
}

export function announceTitleUnlock(title: string): void {
  announceMoment({
    kind: 'title_unlock',
    title,
    body: 'Title earned.',
    intensity: 'medium',
    color: colors.ember,
  });
}

/** Boss/dungeon detection after a quest completion (called by questActions). */
export function announceQuestCompletionMoments(
  db: SqlDatabase,
  row: { id: string; title: string; is_boss: number; dungeon_id: string | null },
): void {
  if (row.is_boss !== 1) return;
  announceMoment({
    kind: 'boss_clear',
    title: 'Boss cleared',
    body: row.title,
    intensity: 'medium',
    color: colors.ember,
  });
  if (!row.dungeon_id) return;
  const remaining = db.first<{ n: number }>(
    `SELECT COUNT(*) AS n FROM quests
     WHERE dungeon_id = ? AND state != 'completed'`,
    [row.dungeon_id],
  );
  if ((remaining?.n ?? 1) > 0) return;
  const dungeon = db.first<{ name: string }>('SELECT name FROM dungeons WHERE id = ?', [
    row.dungeon_id,
  ]);
  announceMoment({
    kind: 'dungeon_cleared',
    title: 'Dungeon cleared',
    body: dungeon?.name ?? null,
    intensity: 'large',
    color: colors.ember,
  });
}

/**
 * Class changes are not generated yet (weekly review does not process
 * worldChanges.class_change). The moment kind and entry point exist so the
 * first producer only has to call this.
 */
export function announceClassChange(newClass: string, reason: string | null = null): void {
  announceMoment({
    kind: 'class_change',
    title: newClass,
    body: reason ?? 'A new class. The System adjusts.',
    intensity: 'large',
    color: colors.ember,
  });
}
