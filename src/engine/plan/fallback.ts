/**
 * Fallback plan (agent.md 11.10, plan.md 6.3b).
 *
 * When the nightly call fails, the user still gets a day: yesterday's plan
 * with effort scaled to 0.7, no sealed content, fresh ids and dates, marked
 * source:'fallback'. When there is no previous plan (fresh install), a small
 * built-in day is produced. Output always passes the validator.
 */
import type { LocalDate, Mode, Persona, Plan, PlannedQuest } from '../types';
import { MODES } from '../constants';
import { validatePlan } from './validate';

export interface FallbackOptions {
  forDates: LocalDate[];
  now?: number;
  /** Seed for regenerated ids; defaults to `fallback-<now>`. */
  seed?: string;
  /** Selected mode; defaults to the previous plan's mode, then Standard. */
  mode?: Mode;
  /** Selected persona; defaults to the previous plan's persona, then default. */
  persona?: Persona;
}

const scaleQuest = (q: PlannedQuest, idSalt: string): PlannedQuest => ({
  ...q,
  key: `${q.key}-${idSalt}`,
  effortMin: Math.max(1, Math.round(q.effortMin * 0.7)),
});

export function generateFallbackPlan(previous: Plan | null, opts: FallbackOptions): Plan {
  const now = opts.now ?? Date.now();
  const seed = opts.seed ?? `fallback-${now}`;
  const salt = seed.slice(-8);

  if (previous) {
    // Repeat the proven structure for each requested date, day-scoped so a
    // two-day fallback is playable on both days.
    const dayCopies = opts.forDates.map((day, dayIndex) => {
      const daySalt = `${salt}-${dayIndex}`;
      return {
        quests: previous.quests.map((q) => ({ ...scaleQuest(q, daySalt), day })),
        dungeons: previous.dungeons.map((d) => ({
          ...d,
          key: `${d.key}-${daySalt}`,
          day,
          entryCondition: undefined,
          floors: d.floors.map((f) => ({ ...scaleQuest(f, daySalt), day })),
          bossFloor: { ...scaleQuest(d.bossFloor, daySalt), day },
        })),
      };
    });
    const fallback: Plan = {
      ...previous,
      version: 1,
      planId: `fallback-${now}`,
      forDates: opts.forDates,
      generatedAt: now,
      source: 'fallback',
      mode: opts.mode ?? previous.mode,
      persona: opts.persona ?? previous.persona,
      // Sealed content is stripped: the fallback is only what we know works.
      sealed: [],
      rules: [],
      wakeTriggers: [],
      nudges: [],
      questions: [],
      quests: dayCopies.flatMap((copy) => copy.quests),
      dungeons: dayCopies.flatMap((copy) => copy.dungeons),
      memoryNotes: [
        `Planner unavailable; using a lighter repeat of ${previous.forDates.join(',')}.`,
      ],
    };

    const check = validatePlan(fallback, { restedYesterday: true });
    if (!check.ok) {
      throw new Error(
        `Fallback plan failed validation: ${check.issues.map((i) => i.code).join(', ')}`,
      );
    }
    return fallback;
  }

  return minimalPlan(opts.forDates, now, salt, opts.mode, opts.persona);
}

/** Built-in gentle day for fresh installs with no history. */
function minimalPlan(
  forDates: LocalDate[],
  now: number,
  salt: string,
  mode: Mode = 'standard',
  persona: Persona = 'default',
): Plan {
  const quest = (
    date: LocalDate,
    key: string,
    title: string,
    objective: string,
    effortMin: number,
    difficulty: 1 | 2 | 3,
    intensity: 1 | 2 | 3,
  ): PlannedQuest => ({
    key: `${key}-${salt}`,
    day: date,
    kind: 'normal',
    title,
    objective,
    target: { value: 1, unit: 'time' },
    timer: { type: 'start_within', minutes: 180 },
    difficulty,
    rewardMultiplier: 1,
    stakes: { level: 0, kind: 'none' },
    cue: 'After you settle in',
    twoMinVersion: 'Do the smallest possible version',
    identityVote: 'Someone who shows up',
    needTag: 'wellbeing',
    effortMin,
    intensity,
    category: 'foundation',
    verification: { kind: 'self' },
    predictedP: MODES.targetCompletion[mode],
    lines: { on_time: 'Done. The day has started.' },
  });

  const quests = forDates.flatMap((date) => [
    quest(date, 'move', 'Move for ten minutes', 'Any movement, anywhere', 10, 1, 1),
    quest(date, 'water', 'Drink water early', 'One full glass before noon', 1, 1, 1),
    quest(
      date,
      'one-thing',
      'One thing that matters',
      'Pick one small thing and finish it',
      25,
      2,
      2,
    ),
  ]);

  const p: Plan = {
    version: 1,
    planId: `fallback-${now}`,
    forDates,
    generatedAt: now,
    source: 'fallback',
    mode,
    persona,
    dayType: 'normal',
    dungeons: [],
    quests,
    sealed: [],
    rules: [],
    questions: [],
    lines: {
      dayOpen: 'The ledger opens. Start small.',
      closeDay: 'The day closes. It counted.',
      insights: [],
      states: {},
    },
    predictedCompletion: 0.7,
    memoryNotes: ['First day, no history; plan is a gentle default.'],
  };
  const check = validatePlan(p, { restedYesterday: true });
  if (!check.ok) {
    throw new Error(`Minimal fallback plan failed validation: ${JSON.stringify(check.issues)}`);
  }
  return p;
}
