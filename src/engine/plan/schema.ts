/**
 * Plan schema (agent.md 10.1) — single source of truth for the plan contract.
 * The JSON Schema for the AI is generated from these zod definitions so the
 * contract can never drift. Semantic bounds (ranges, budgets, caps) live in
 * ./validate.ts, not here: this file only enforces structure and types.
 */
import { z } from 'zod';

import type { Condition, Plan } from '../types';

export const localDateSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, 'expected YYYY-MM-DD');

export const localTimeSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'expected HH:mm (24h)');

const shortString = (max: number) => z.string().min(1).max(max);
const keyString = z.string().min(1).max(64);

export const rankSchema = z.enum(['E', 'D', 'C', 'B', 'A', 'S']);
export const raritySchema = z.enum(['common', 'rare', 'epic', 'legendary']);
export const modeSchema = z.enum(['standard', 'hard', 'no_mercy']);
export const personaSchema = z.enum(['default', 'sarcastic', 'cute']);
export const dayTypeSchema = z.enum(['normal', 'boss', 'recovery', 'rest', 'catch_up']);

export const userStateSchema = z.enum([
  'active',
  'idle',
  'scrolling',
  'in_quest',
  'resting',
  'sleeping',
  'away',
]);

// --- Conditions (recursive) -------------------------------------------------

const leafTimeBetween = z.object({
  leaf: z.literal('time_between'),
  from: localTimeSchema,
  to: localTimeSchema,
});
const leafRandomWindow = z.object({
  leaf: z.literal('random_window'),
  from: localTimeSchema,
  to: localTimeSchema,
  seed: z.string().min(1).max(64),
});
const leafQuestState = z.object({
  leaf: z.literal('quest_state'),
  questId: z.string().min(1),
  state: z.enum([
    'sealed',
    'offered',
    'accepted',
    'in_progress',
    'completed',
    'partial',
    'declined',
    'expired',
    'rerolled',
  ]),
});
const leafFloorsDoneBefore = z.object({
  leaf: z.literal('floors_done_before'),
  time: localTimeSchema,
});
const leafStreakGte = z.object({ leaf: z.literal('streak_gte'), n: z.number().int().min(0) });
const leafDayTypeIs = z.object({ leaf: z.literal('day_type_is'), dayType: dayTypeSchema });
const leafIdleMinutesGte = z.object({
  leaf: z.literal('idle_minutes_gte'),
  n: z.number().int().min(1),
});
const leafUserStateIn = z.object({
  leaf: z.literal('user_state_in'),
  states: z.array(userStateSchema).min(1),
});
const leafScrollMinutesGte = z.object({
  leaf: z.literal('scroll_minutes_gte'),
  n: z.number().min(0),
  windowMin: z
    .number()
    .int()
    .min(1)
    .max(24 * 60),
  categories: z.array(z.string().min(1)).min(1),
});
const leafCompletedCountGte = z.object({
  leaf: z.literal('completed_count_gte'),
  n: z.number().int().min(1),
});
const leafTagPresent = z.object({ leaf: z.literal('tag_present'), tag: z.string().min(1).max(64) });
const leafModeIs = z.object({ leaf: z.literal('mode_is'), mode: modeSchema });

const conditionLeafSchema = z.discriminatedUnion('leaf', [
  leafTimeBetween,
  leafRandomWindow,
  leafQuestState,
  leafFloorsDoneBefore,
  leafStreakGte,
  leafDayTypeIs,
  leafIdleMinutesGte,
  leafUserStateIn,
  leafScrollMinutesGte,
  leafCompletedCountGte,
  leafTagPresent,
  leafModeIs,
]);

export const conditionSchema: z.ZodType<Condition> = z.lazy(() =>
  z.union([
    z.object({ kind: z.literal('all'), children: z.array(conditionSchema).min(1) }),
    z.object({ kind: z.literal('any'), children: z.array(conditionSchema).min(1) }),
    z.object({ kind: z.literal('not'), child: conditionSchema }),
    conditionLeafSchema,
  ]),
);

// --- Quests -----------------------------------------------------------------

export const questTargetSchema = z.object({
  value: z.number().positive(),
  unit: shortString(40),
});

export const questTimerSchema = z
  .discriminatedUnion('type', [
    z.object({
      type: z.literal('start_within'),
      minutes: z.number().int().positive(),
    }),
    z.object({
      type: z.literal('finish_by'),
      minutes: z.number().int().positive().optional(),
      atClockTime: localTimeSchema.optional(),
    }),
  ])
  .refine((t) => t.type !== 'finish_by' || t.minutes !== undefined || t.atClockTime !== undefined, {
    message: 'finish_by requires minutes or atClockTime',
  });

export const verificationSchema = z.object({
  kind: z.enum(['self', 'usage', 'health']),
  metric: z.string().max(64).optional(),
  minValue: z.number().optional(),
  windowDays: z.number().int().min(1).max(90).optional(),
});

export const stakesSchema = z.object({
  level: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]),
  kind: z.enum(['none', 'xp', 'gold', 'streak']),
});

const replyLineText = z.string().min(1).max(280);
export const replyLinesSchema = z.object({
  on_time: replyLineText.optional(),
  late: replyLineText.optional(),
  partial: replyLineText.optional(),
  dodged: replyLineText.optional(),
  streak_n: replyLineText.optional(),
  personal_best: replyLineText.optional(),
  boss_clear: replyLineText.optional(),
  generic: replyLineText.optional(),
});

export const plannedQuestSchema = z.object({
  key: keyString,
  day: localDateSchema.optional(),
  kind: z.enum(['normal', 'boss', 'hidden', 'interrupt', 'setup']),
  title: shortString(40),
  objective: shortString(140),
  target: questTargetSchema,
  timer: questTimerSchema,
  difficulty: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]),
  rewardMultiplier: z.number().min(0.8).max(1.2),
  stakes: stakesSchema,
  cue: shortString(140),
  twoMinVersion: shortString(140),
  identityVote: shortString(120),
  needTag: shortString(48),
  effortMin: z.number().min(0),
  intensity: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]),
  category: shortString(48),
  verification: verificationSchema,
  predictedP: z.number().min(0).max(1),
  lines: replyLinesSchema,
});

// --- Dungeons ---------------------------------------------------------------

export const dungeonSchema = z.object({
  key: keyString,
  day: localDateSchema.optional(),
  name: shortString(60),
  rank: rankSchema,
  theme: shortString(120),
  entryCondition: conditionSchema.optional(),
  window: z.object({ start: localTimeSchema, end: localTimeSchema }),
  floors: z.array(plannedQuestSchema).min(1),
  bossFloor: plannedQuestSchema,
  failureOutcome: z.enum(['reopen_smaller', 'rank_cost']),
  rewardIntent: shortString(200),
});

// --- Sealed events, rules, questions -----------------------------------------

export const sealedEventSchema = z.object({
  id: keyString,
  day: localDateSchema.optional(),
  type: z.enum(['hidden_quest', 'interrupt', 'random_event', 'question']),
  payloadRef: z.string().min(1).max(64),
  condition: conditionSchema,
  window: z.object({ start: localTimeSchema, end: localTimeSchema }),
  maxFires: z.number().int().min(1).max(3).default(1),
});

export const ruleActionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('reveal'), questKey: keyString }),
  z.object({ type: z.literal('shrink') }),
  z.object({ type: z.literal('add_two_min'), questKey: keyString }),
  z.object({ type: z.literal('set_day_type'), dayType: dayTypeSchema }),
]);

export const ruleSchema = z.object({
  id: keyString,
  condition: conditionSchema,
  action: ruleActionSchema,
});

export const questionCardSchema = z
  .object({
    key: keyString,
    day: localDateSchema.optional(),
    type: z.enum(['single', 'multi', 'slider', 'ranking', 'text']),
    prompt: shortString(200),
    options: z.array(z.string().min(1).max(80)).max(10).optional(),
    min: z.number().optional(),
    max: z.number().optional(),
    targetFile: z.string().min(1).max(120),
    reason: shortString(200),
  })
  .refine(
    (q) =>
      q.type === 'single' || q.type === 'multi' || q.type === 'ranking'
        ? (q.options?.length ?? 0) >= 2
        : true,
    { message: 'single/multi/ranking questions need at least 2 options' },
  );

// --- World changes, wake triggers, market ------------------------------------

export const worldChangeSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('new_stat'),
    name: shortString(40),
    description: shortString(200),
    evidence: z.array(shortString(80)).min(1).max(6),
  }),
  z.object({
    kind: z.literal('new_set'),
    name: shortString(60),
    theme: shortString(120),
    size: z.number().int().min(6).max(12),
    items: z
      .array(z.object({ name: shortString(60), rarity: raritySchema }))
      .min(6)
      .max(12),
  }),
  z.object({
    kind: z.literal('new_title'),
    name: shortString(40),
    description: shortString(200),
    evidence: shortString(200),
  }),
  z.object({
    kind: z.literal('class_change'),
    newClass: shortString(60),
    reason: shortString(200),
  }),
]);

export const wakeTriggerSchema = z.object({
  id: keyString,
  reason: shortString(160),
  condition: conditionSchema,
});

export const nudgeSchema = z.object({
  key: keyString,
  day: localDateSchema.optional(),
  at: localTimeSchema,
  text: shortString(160),
});

export const marketItemSchema = z.object({
  id: keyString,
  name: shortString(60),
  kind: z.enum([
    'streak_shield',
    'quest_reroll',
    'rest_pass',
    'xp_boost',
    'cooldown_lift',
    'shard_exchange',
    'access',
  ]),
  blurb: z.string().max(160).optional(),
});

// --- Day lines ----------------------------------------------------------------

/** Code-checkable evidence an insight claim must carry to be shown (T7.8). */
export const insightEvidenceSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('completions_before'),
    time: localTimeSchema,
    minCount: z.number().int().min(1).max(100),
  }),
  z.object({
    kind: z.literal('category_completion'),
    category: shortString(40),
    minRate: z.number().min(0).max(1),
    minSamples: z.number().int().min(1).max(100),
  }),
  z.object({ kind: z.literal('streak_gte'), days: z.number().int().min(1).max(365) }),
  z.object({
    kind: z.literal('total_completions_gte'),
    count: z.number().int().min(1).max(10000),
  }),
]);

export const insightCandidateSchema = z.union([
  shortString(200),
  z.object({ text: shortString(200), evidence: insightEvidenceSchema }),
]);

export const dayLinesSchema = z.object({
  dayOpen: shortString(240),
  closeDay: shortString(240),
  insights: z.array(insightCandidateSchema).max(5),
  states: z.record(z.string().max(64), z.string().max(240)),
});

// --- Root ----------------------------------------------------------------------

export const planSchema = z
  .object({
    version: z.literal(1),
    planId: z.string().min(8).max(64),
    forDates: z.array(localDateSchema).min(1).max(2),
    generatedAt: z.number().int().positive(),
    source: z.enum(['ai', 'fallback', 'mock']),
    mode: modeSchema,
    persona: personaSchema,
    dayType: dayTypeSchema,
    focusNeed: shortString(80).optional(),
    dungeons: z.array(dungeonSchema).max(2),
    quests: z.array(plannedQuestSchema),
    sealed: z.array(sealedEventSchema),
    rules: z.array(ruleSchema),
    questions: z.array(questionCardSchema),
    lines: dayLinesSchema,
    gateTheme: shortString(80).optional(),
    marketStock: z.array(marketItemSchema).max(12).optional(),
    worldChanges: z.array(worldChangeSchema).max(4).optional(),
    wakeTriggers: z.array(wakeTriggerSchema).max(4).optional(),
    nudges: z.array(nudgeSchema).max(16).optional(),
    predictedCompletion: z.number().min(0).max(1),
    memoryNotes: z.array(shortString(280)).max(2),
  })
  .superRefine((plan, ctx) => {
    const checkDay = (day: string | undefined, path: (string | number)[]) => {
      if (day && !plan.forDates.includes(day)) {
        ctx.addIssue({
          code: 'custom',
          path,
          message: `day must be one of ${plan.forDates.join(', ')}`,
        });
      }
    };
    plan.dungeons.forEach((d, i) => checkDay(d.day, ['dungeons', i, 'day']));
    plan.quests.forEach((q, i) => checkDay(q.day, ['quests', i, 'day']));
    plan.sealed.forEach((ev, i) => checkDay(ev.day, ['sealed', i, 'day']));
    plan.questions.forEach((q, i) => checkDay(q.day, ['questions', i, 'day']));
    (plan.nudges ?? []).forEach((n, i) => checkDay(n.day, ['nudges', i, 'day']));
  });

/** JSON Schema for the AI's structured-output contract (one source of truth). */
export function planJsonSchema(): Record<string, unknown> {
  return z.toJSONSchema(planSchema, { target: 'draft-2020-12' }) as Record<string, unknown>;
}

export type PlanParseResult =
  { success: true; plan: Plan } | { success: false; issues: { path: string; message: string }[] };

export function parsePlan(data: unknown): PlanParseResult {
  const result = planSchema.safeParse(data);
  if (result.success) return { success: true, plan: result.data as Plan };
  return {
    success: false,
    issues: result.error.issues.map((i) => ({
      path: i.path.map(String).join('.'),
      message: i.message,
    })),
  };
}
