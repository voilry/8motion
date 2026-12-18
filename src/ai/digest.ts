/**
 * Day digest builder (plan.md 5.2/6.3).
 *
 * The digest is what the planner "remembers" about a day. Hard rules:
 * - Raw app/package names can never appear: usage enters as pre-aggregated,
 *   code-normalized categories filtered through an allowlist, minutes only.
 * - Usage and health sections exist only when the user opted in; passing
 *   data while opted out throws (a wiring bug must fail loudly, not leak).
 * - Output is deterministic for fixed inputs — golden-test friendly.
 */
import { TAG_LABELS } from '../intelligence/tagger';

export const USAGE_CATEGORIES = [
  'social',
  'video',
  'games',
  'music',
  'news',
  'reading',
  'communication',
  'productivity',
  'shopping',
  'other',
] as const;
export type UsageCategory = (typeof USAGE_CATEGORIES)[number];

export interface UsageSignal {
  category: string;
  minutes: number;
}

export interface HealthSignal {
  steps?: number;
  sleepMinutes?: number;
  workouts?: number;
}

export type QuestOutcomeLabel = 'completed' | 'partial' | 'declined' | 'expired';

export interface QuestOutcomeInput {
  title: string;
  outcome: QuestOutcomeLabel;
  effortMin?: number;
  /** Predicted completion probability, 0..1. */
  predictedP?: number;
}

export interface BuildDigestInput {
  date: string;
  daysMissed: number;
  outcomes: QuestOutcomeInput[];
  mood?: string | null;
  note?: string | null;
  /** On-device note tags; unknown labels are discarded before prompting. */
  noteTags?: string[] | null;
  /** Total active minutes across quests, if tracked. */
  focusMinutes?: number;
  usage?: UsageSignal[] | null;
  usageOptedIn?: boolean;
  health?: HealthSignal | null;
  healthOptedIn?: boolean;
  calibration?: { meanError: number; samples: number } | null;
}

const NOTE_MAX = 280;
const TITLE_MAX = 80;

const clean = (s: string, max: number): string => s.replace(/\s+/g, ' ').trim().slice(0, max);

function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return h > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`;
}

function renderUsage(signals: UsageSignal[]): string | null {
  const totals = new Map<UsageCategory, number>();
  for (const s of signals) {
    const normalized = s.category.trim().toLowerCase();
    if (!(USAGE_CATEGORIES as readonly string[]).includes(normalized)) continue;
    const minutes = Math.max(0, Math.round(s.minutes));
    if (minutes === 0) continue;
    totals.set(
      normalized as UsageCategory,
      (totals.get(normalized as UsageCategory) ?? 0) + minutes,
    );
  }
  if (totals.size === 0) return null;
  const parts = [...totals.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([cat, min]) => `${cat} ${min}m`);
  return `usage (opt-in): ${parts.join(' · ')}`;
}

function renderHealth(h: HealthSignal): string | null {
  const parts: string[] = [];
  if (typeof h.steps === 'number' && h.steps >= 0) parts.push(`${Math.round(h.steps)} steps`);
  if (typeof h.sleepMinutes === 'number' && h.sleepMinutes >= 0) {
    parts.push(`sleep ${formatDuration(h.sleepMinutes)}`);
  }
  if (typeof h.workouts === 'number' && h.workouts >= 0) {
    parts.push(`${h.workouts} workout${h.workouts === 1 ? '' : 's'}`);
  }
  return parts.length ? `health: ${parts.join(' · ')}` : null;
}

/** Standalone opt-in signal section used by the live nightly collector. */
export function buildSignalDigest(
  input: Pick<BuildDigestInput, 'usage' | 'usageOptedIn' | 'health' | 'healthOptedIn'>,
): string | null {
  const lines: string[] = [];
  if (input.usage !== undefined && input.usage !== null) {
    if (!input.usageOptedIn) {
      throw new Error('Usage data provided while usage sharing is disabled');
    }
    const rendered = renderUsage(input.usage);
    if (rendered) lines.push(rendered);
  }
  if (input.health !== undefined && input.health !== null) {
    if (!input.healthOptedIn) {
      throw new Error('Health data provided while health sharing is disabled');
    }
    const rendered = renderHealth(input.health);
    if (rendered) lines.push(rendered);
  }
  return lines.length > 0 ? lines.join('\n') : null;
}

export function buildDigest(input: BuildDigestInput): string {
  const lines: string[] = [`# Day digest — ${input.date}`, `days_missed: ${input.daysMissed}`];

  if (input.outcomes.length === 0) {
    lines.push('quests: none attempted');
  } else {
    lines.push('quests:');
    for (const q of input.outcomes) {
      const effort = typeof q.effortMin === 'number' ? ` (${Math.round(q.effortMin)}m` : '';
      const predicted =
        typeof q.predictedP === 'number' ? `, predicted ${q.predictedP.toFixed(2)}` : '';
      const close = effort !== '' ? `${effort}${predicted})` : '';
      lines.push(`- [${q.outcome}] ${clean(q.title, TITLE_MAX)}${close}`);
    }
  }

  if (typeof input.focusMinutes === 'number') {
    lines.push(`focus: ${Math.round(input.focusMinutes)}m total`);
  }

  const debriefBits: string[] = [];
  if (input.mood) debriefBits.push(`mood=${clean(input.mood, 40)}`);
  if (input.note) debriefBits.push(`note="${clean(input.note, NOTE_MAX)}"`);
  if (debriefBits.length) lines.push(`debrief: ${debriefBits.join('; ')}`);
  const noteTags = [...new Set(input.noteTags ?? [])]
    .filter((tag) => (TAG_LABELS as readonly string[]).includes(tag))
    .sort();
  if (noteTags.length > 0) lines.push(`note_tags: ${noteTags.join(', ')}`);

  if (input.calibration && input.calibration.samples >= 5) {
    const { meanError, samples } = input.calibration;
    const direction =
      meanError > 0.05 ? 'over-predicts' : meanError < -0.05 ? 'under-predicts' : 'well-calibrated';
    lines.push(`calibration: ${direction} (mean error ${meanError.toFixed(2)}, n=${samples})`);
  }

  const signals = buildSignalDigest(input);
  if (signals) lines.push(signals);

  return lines.join('\n');
}
