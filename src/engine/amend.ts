/**
 * Mid-day plan surgery (plan.md 6.4): a tiny, bounded set of operations the
 * cheap mid-day model may request when the user's day changes under them.
 *
 * Bounds enforced here, in code — never by the prompt:
 * - at most 3 ops per amendment;
 * - only still-open quests (offered / accepted / in_progress, unsealed);
 * - the boss floor cannot be dropped (can be shrunk or swapped);
 * - shrink must reduce effort (min 5 minutes);
 * - a swap may not exceed the original effort or intensity, and passes the
 *   safety floor on its text;
 * - `rescope_day` clears the rest of the day and cannot be combined with
 *   other ops.
 */
import { findBannedPatterns } from './safety/floor';

export type AmendOp =
  | { op: 'shrink_effort'; quest_key: string; minutes: number }
  | { op: 'drop_quest'; quest_key: string; reason: string }
  | {
      op: 'swap_quest';
      quest_key: string;
      replacement: {
        title: string;
        objective: string;
        effort_min: number;
        intensity: number;
        category: string;
      };
    }
  | { op: 'rescope_day' };

export interface AmendableQuest {
  key: string;
  isBoss: boolean;
  sealed: boolean;
  state: string; // quest state as stored
  effortMin: number;
  intensity: number;
}

export interface AmendValidation {
  ok: boolean;
  errors: string[];
}

const OPEN_STATES = new Set(['offered', 'accepted', 'in_progress']);

export function validateAmendOps(
  ops: AmendOp[],
  quests: AmendableQuest[],
): AmendValidation {
  const errors: string[] = [];

  if (ops.length === 0) errors.push('at least one op is required');
  if (ops.length > 3) errors.push(`at most 3 ops per amendment, got ${ops.length}`);

  const byKey = new Map(quests.map((q) => [q.key, q]));

  const rescopes = ops.filter((o) => o.op === 'rescope_day').length;
  if (rescopes > 0 && ops.length > 1) {
    errors.push('rescope_day cannot be combined with other ops');
  }

  const touched = new Set<string>();
  for (const op of ops) {
    if (op.op === 'rescope_day') continue;

    const q = byKey.get(op.quest_key);
    if (!q) {
      errors.push(`quest "${op.quest_key}" not found in the active plan`);
      continue;
    }
    if (touched.has(op.quest_key)) {
      errors.push(`quest "${op.quest_key}" is targeted by more than one op`);
    }
    touched.add(op.quest_key);

    if (q.sealed) errors.push(`quest "${op.quest_key}" is sealed and cannot be amended`);
    if (!OPEN_STATES.has(q.state)) {
      errors.push(`quest "${op.quest_key}" is ${q.state}; only offered/accepted/in_progress quests can be amended`);
    }

    switch (op.op) {
      case 'shrink_effort':
        if (!Number.isFinite(op.minutes) || op.minutes < 5) {
          errors.push(`shrink_effort "${op.quest_key}": minutes must be >= 5`);
        } else if (op.minutes >= q.effortMin) {
          errors.push(`shrink_effort "${op.quest_key}": ${op.minutes}m is not smaller than the current ${q.effortMin}m`);
        }
        break;
      case 'drop_quest':
        if (q.isBoss) errors.push('the boss quest cannot be dropped');
        if (!op.reason || op.reason.trim().length < 3) {
          errors.push(`drop_quest "${op.quest_key}": a short reason is required`);
        }
        break;
      case 'swap_quest': {
        const r = op.replacement;
        if (!r.title.trim() || r.title.length > 80) {
          errors.push('swap_quest replacement title missing or too long (max 80 chars)');
        }
        if (!r.objective.trim()) errors.push('swap_quest replacement needs an objective');
        if (!Number.isFinite(r.effort_min) || r.effort_min < 5) {
          errors.push('swap_quest replacement effort_min must be >= 5');
        } else if (r.effort_min > q.effortMin) {
          errors.push(`swap_quest "${op.quest_key}": replacement effort ${r.effort_min}m exceeds the original ${q.effortMin}m`);
        }
        if (r.intensity < 1 || r.intensity > 5) {
          errors.push('swap_quest replacement intensity must be 1..5');
        } else if (r.intensity > q.intensity) {
          errors.push(`swap_quest "${op.quest_key}": replacement intensity ${r.intensity} exceeds the original ${q.intensity}`);
        }
        for (const hit of findBannedPatterns(`${r.title} ${r.objective}`)) {
          errors.push(`swap_quest "${op.quest_key}": banned content (${hit})`);
        }
        break;
      }
    }
  }

  return { ok: errors.length === 0, errors };
}
