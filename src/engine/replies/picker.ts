/**
 * Reply picker (agent.md 11.10). Pre-written lines from the plan are chosen
 * by outcome tags in a fixed priority order; missing variants fall back to
 * `generic`. Embedding-assisted matching can come later behind this seam.
 */
import type { ReplyLines, ReplyTag } from '../types';

export type ReplyOutcome = 'on_time' | 'late' | 'partial' | 'dodged';

export interface ReplyContext {
  outcome: ReplyOutcome;
  isBossClear?: boolean;
  isPersonalBest?: boolean;
  /** Current consecutive-day streak including today, if known. */
  streak?: number;
}

/** Streak announcements trigger at this length and every multiple above it. */
export const STREAK_ANNOUNCE_AT = 5;

export function pickReply(lines: ReplyLines, ctx: ReplyContext): string | null {
  const tryTags = (tags: ReplyTag[]): string | null => {
    for (const tag of tags) {
      const line = lines[tag];
      if (line) return line;
    }
    return null;
  };

  if (ctx.isBossClear) {
    const line = tryTags(['boss_clear', 'on_time', 'generic']);
    if (line) return line;
  }
  if (ctx.isPersonalBest) {
    const line = tryTags(['personal_best', 'on_time', 'generic']);
    if (line) return line;
  }
  if (ctx.streak != null && ctx.streak >= STREAK_ANNOUNCE_AT && ctx.streak % STREAK_ANNOUNCE_AT === 0) {
    const line = tryTags(['streak_n', 'on_time', 'generic']);
    if (line) return line;
  }

  switch (ctx.outcome) {
    case 'on_time':
      return tryTags(['on_time', 'generic']);
    case 'late':
      return tryTags(['late', 'on_time', 'generic']);
    case 'partial':
      return tryTags(['partial', 'on_time', 'generic']);
    case 'dodged':
      return tryTags(['dodged', 'generic']);
  }
}
