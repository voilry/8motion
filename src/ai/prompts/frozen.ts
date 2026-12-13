/**
 * The frozen prefix: the part of the prompt that never varies between runs.
 *
 * Built once at module load from the seed (identity, rules) plus the
 * provider-facing tool contract. Byte-stable: `frozenPrefixSha256()` is
 * pinned in tests, so any accidental drift fails CI. Per-user persona and
 * mode are separate, still-mostly-static blocks appended after it — the
 * variable part of the prompt (MAP, snapshot, digest) never enters either.
 */
import { MEMORY_SEED } from '../memory/seed.generated';
import { sha256Hex } from '../memory/sha256';
import { MODES } from '../../engine/constants';
import type { Mode, Persona } from '../../engine/types';

const seedContent = (path: string): string => {
  const file = MEMORY_SEED.find((f) => f.path === path);
  if (!file) throw new Error(`Seed file missing: ${path}`);
  return file.content.trim();
};

/** Provider-facing rules of engagement. Task-specific tool lists are NOT here. */
const TOOL_CONTRACT = `# Tool contract
- Tools for your task are provided with the request. Never call one that was not provided.
- Read before you write. World writes require reading world/stats.md in the same run; skipping it errors.
- core/ is read-only. If you want to change a rule, you cannot — say so instead.
- If a tool returns an error, adapt or stop. Never argue with a tool error by retrying it verbatim.
- Every run ends by calling the terminal tool for the task (e.g. submit_plan) or by explaining why you could not.
- Budgets are real. When a budget is spent, adapt the plan to what remains; do not push against it.`;

const OUTPUT_CONTRACT = `# Output discipline
- No preamble, no sign-off. The tools are the output.
- Never fabricate file contents, stats, streaks, or history. If you did not read it, it does not exist.
- Numbers you state must come from the snapshot or from memory files you actually read.`;

export const FROZEN_BASE = [
  seedContent('core/identity.md'),
  seedContent('core/rules.md'),
  TOOL_CONTRACT,
  OUTPUT_CONTRACT,
].join('\n\n');

export const FROZEN_BASE_SHA256 = sha256Hex(FROZEN_BASE);

const PERSONA_FILES: Record<Persona, string> = {
  default: 'core/personas/default.md',
  sarcastic: 'core/personas/sarcastic.md',
  cute: 'core/personas/cute.md',
};

export function personaBlock(persona: Persona): string {
  return `# Persona\n\n${seedContent(PERSONA_FILES[persona])}`;
}

const MODE_TEXT: Record<Mode, { label: string; body: string }> = {
  standard: {
    label: 'Standard',
    body: `Target ~${Math.round(MODES.targetCompletion.standard * 100)}% quest completion. A few vetoes per week allowed. Missed day: the day's earnings are forfeited and the streak resets. Stakes cap 1, intensity cap 4, daily effort cap ${MODES.effortCap.standard} minutes.`,
  },
  hard: {
    label: 'Hard',
    body: `Target ~${Math.round(MODES.targetCompletion.hard * 100)}%. Rare vetoes. Missed day: day's earnings forfeited, streak resets, and roughly ${Math.round(MODES.penaltyPerDay.hard * 100)}% of banked XP and gold is cut (weekly cap ${Math.round(MODES.penaltyWeeklyCap.hard * 100)}%). Stakes cap 2, intensity cap 5, daily effort cap ${MODES.effortCap.hard} minutes.`,
  },
  no_mercy: {
    label: 'No Mercy',
    body: `Target ~${Math.round(MODES.targetCompletion.no_mercy * 100)}%. No vetoes. Missed day: roughly ${Math.round(MODES.penaltyPerDay.no_mercy * 100)}% of banked XP and gold cut (weekly cap ${Math.round(MODES.penaltyWeeklyCap.no_mercy * 100)}%), streak resets, and the rank can slip. Dodged quests return until cleared. Stakes cap 3, intensity cap 5, daily effort cap ${MODES.effortCap.no_mercy} minutes.`,
  },
};

export function modeBlock(mode: Mode): string {
  const { label, body } = MODE_TEXT[mode];
  return `# Mode: ${label}\n\n${body}\nInside the mode you read the user: overperformers get bigger quests, underperformers get shrunk quests or a held line, per the evidence.`;
}

/** Full stable prefix for a persona+mode pair. Deterministic. */
export function stablePrefix(persona: Persona, mode: Mode): string {
  return `${FROZEN_BASE}\n\n${personaBlock(persona)}\n\n${modeBlock(mode)}`;
}

export function stablePrefixSha256(persona: Persona, mode: Mode): string {
  return sha256Hex(stablePrefix(persona, mode));
}

export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}
