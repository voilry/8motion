/**
 * Semantic plan validator (agent.md 10.2).
 *
 * parsePlan (schema) checks structure; this module checks *meaning*:
 * budgets, bounds, caps, copy rules, reward-field bans, anti-repetition
 * and the safety floor. Every issue carries a stable code so callers can
 * feed them back to the AI for a retry.
 *
 * Anti-repetition accepts precomputed embedding maxima from the async Phase 9
 * adapter and retains lexical cosine as the synchronous/failure fallback.
 */
import { BUDGETS, MODES, PLAN_BOUNDS } from '../constants';
import type { Mode, PlannedQuest, Plan, Persona } from '../types';
import { cosineSimilarity, normalizeForSimilarity } from '../text/similarity';
import { parsePlan } from './schema';
import { checkPlanSafety, type SafetyContext } from '../safety/floor';

export interface ValidationIssue {
  code: string;
  path: string;
  message: string;
}

export interface ValidatorContext extends SafetyContext {
  /** Defaults to plan.mode when omitted. */
  mode?: Mode;
  persona?: Persona;
  /** Stats created within the rolling 7-day window (for the 1/week cap). */
  statsCreatedInLast7d?: number;
  /** Total active stats (for the 6-stat total cap). */
  totalStats?: number;
  /** Quests from the lookback window, for anti-repetition. */
  recentQuestSummaries?: string[];
  /** Precomputed embedding maxima keyed by quest path (the async Phase 9 adapter). */
  questSimilarityScores?: Readonly<Record<string, number>>;
}

export interface ValidationResult {
  ok: boolean;
  issues: ValidationIssue[];
}

const ALL_CAPS_RE = /\b[A-Z][A-Z0-9]{3,}\b/; // 4+ chars, all caps
const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE00}-\u{FE0F}\u{1F000}-\u{1F0FF}]/u;

const issue = (code: string, path: string, message: string): ValidationIssue => ({
  code,
  path,
  message,
});

function allQuests(plan: Plan): PlannedQuest[] {
  return planQuestEntries(plan).map((entry) => entry.quest);
}

export function planQuestEntries(plan: Plan): { quest: PlannedQuest; path: string }[] {
  return [
    ...plan.dungeons.flatMap((dungeon, dungeonIndex) => [
      ...dungeon.floors.map((quest, floorIndex) => ({
        quest,
        path: `dungeons[${dungeonIndex}].floors[${floorIndex}]`,
      })),
      { quest: dungeon.bossFloor, path: `dungeons[${dungeonIndex}].bossFloor` },
    ]),
    ...plan.quests.map((quest, index) => ({ quest, path: `quests[${index}]` })),
  ];
}

function copyScanTargets(plan: Plan): { path: string; text: string }[] {
  const out: { path: string; text: string }[] = [];
  const push = (path: string, text: string | undefined) => text && out.push({ path, text });
  const scanQuest = (q: PlannedQuest, path: string) => {
    push(`${path}.title`, q.title);
    push(`${path}.objective`, q.objective);
    push(`${path}.cue`, q.cue);
    push(`${path}.twoMinVersion`, q.twoMinVersion);
    push(`${path}.identityVote`, q.identityVote);
    for (const [k, v] of Object.entries(q.lines)) push(`${path}.lines.${k}`, v);
  };
  plan.dungeons.forEach((d, i) => {
    push(`dungeons[${i}].name`, d.name);
    push(`dungeons[${i}].theme`, d.theme);
    push(`dungeons[${i}].rewardIntent`, d.rewardIntent);
    d.floors.forEach((q, j) => scanQuest(q, `dungeons[${i}].floors[${j}]`));
    scanQuest(d.bossFloor, `dungeons[${i}].bossFloor`);
  });
  plan.quests.forEach((q, i) => scanQuest(q, `quests[${i}]`));
  plan.lines && push('lines.dayOpen', plan.lines.dayOpen);
  push('lines.closeDay', plan.lines.closeDay);
  plan.lines.insights.forEach((t, i) =>
    push(`lines.insights[${i}]`, typeof t === 'string' ? t : t.text),
  );
  Object.entries(plan.lines.states).forEach(([k, v]) => push(`lines.states.${k}`, v));
  plan.questions.forEach((q, i) => {
    push(`questions[${i}].prompt`, q.prompt);
    q.options?.forEach((o, j) => push(`questions[${i}].options[${j}]`, o));
  });
  (plan.nudges ?? []).forEach((n, i) => push(`nudges[${i}].text`, n.text));
  return out;
}

const FORBIDDEN_REWARD_KEYS = new Set([
  'xp',
  'gold',
  'keys',
  'shards',
  'reward',
  'rewards',
  'xpReward',
  'goldReward',
  'rewardXp',
  'rewardGold',
]);

function scanForbiddenRewardKeys(raw: unknown, path: string, out: ValidationIssue[]): void {
  if (Array.isArray(raw)) {
    raw.forEach((v, i) => scanForbiddenRewardKeys(v, `${path}[${i}]`, out));
    return;
  }
  if (raw && typeof raw === 'object') {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (FORBIDDEN_REWARD_KEYS.has(k)) {
        out.push(
          issue(
            'REWARD_FIELD_FORBIDDEN',
            path ? `${path}.${k}` : k,
            `Plans may not set "${k}"; rewards are computed by code from difficulty and rewardMultiplier.`,
          ),
        );
      } else {
        scanForbiddenRewardKeys(v, path ? `${path}.${k}` : k, out);
      }
    }
  }
}

export function validatePlan(input: unknown, ctx: ValidatorContext = {}): ValidationResult {
  const issues: ValidationIssue[] = [];

  // Raw scan for reward fields (schema would silently strip them).
  scanForbiddenRewardKeys(input, '', issues);

  const parsed = parsePlan(input);
  if (!parsed.success) {
    for (const i of parsed.issues) {
      issues.push(issue('SCHEMA', i.path, i.message));
    }
    return { ok: false, issues };
  }
  const plan = parsed.plan;
  const mode = ctx.mode ?? plan.mode;
  const persona = ctx.persona ?? plan.persona;
  const days = plan.forDates.length;

  const quests = allQuests(plan);

  // --- Dungeon shape -------------------------------------------------------
  if (plan.dungeons.length > Math.max(1, days)) {
    issues.push(
      issue(
        'TOO_MANY_DUNGEONS',
        'dungeons',
        `At most one active dungeon per day (got ${plan.dungeons.length} for ${days} day(s)).`,
      ),
    );
  }
  plan.dungeons.forEach((d, i) => {
    const totalFloors = d.floors.length + 1;
    if (
      totalFloors < PLAN_BOUNDS.floorsPerDungeonMin ||
      totalFloors > PLAN_BOUNDS.floorsPerDungeonMax
    ) {
      issues.push(
        issue(
          'FLOOR_COUNT',
          `dungeons[${i}]`,
          `Dungeon must have ${PLAN_BOUNDS.floorsPerDungeonMin}–${PLAN_BOUNDS.floorsPerDungeonMax} floors including the boss (got ${totalFloors}).`,
        ),
      );
    }
    const expectedFailure = mode === 'standard' ? 'reopen_smaller' : 'rank_cost';
    if (d.failureOutcome !== expectedFailure) {
      issues.push(
        issue(
          'FAILURE_OUTCOME_MODE',
          `dungeons[${i}].failureOutcome`,
          `Mode ${mode} requires failureOutcome "${expectedFailure}".`,
        ),
      );
    }
  });

  // --- Quest counts ----------------------------------------------------------
  if (quests.length > PLAN_BOUNDS.questsPerDayMax * days) {
    issues.push(
      issue(
        'TOO_MANY_QUESTS',
        'quests',
        `At most ${PLAN_BOUNDS.questsPerDayMax} quests per day (${PLAN_BOUNDS.questsPerDayMax * days} for ${days} day(s)); got ${quests.length}.`,
      ),
    );
  }
  const kindCount = (k: string) =>
    quests.filter((q) => q.kind === k).length +
    plan.sealed.filter(
      (s) => s.type === (k === 'interrupt' ? 'interrupt' : k === 'hidden' ? 'hidden_quest' : k),
    ).length;
  if (kindCount('interrupt') > PLAN_BOUNDS.interruptsPerDayMax * days) {
    issues.push(
      issue(
        'TOO_MANY_INTERRUPTS',
        'quests',
        `At most ${PLAN_BOUNDS.interruptsPerDayMax} interrupt quests per day.`,
      ),
    );
  }
  if (kindCount('hidden') > PLAN_BOUNDS.hiddenPerDayMax * days) {
    issues.push(
      issue(
        'TOO_MANY_HIDDEN',
        'quests',
        `At most ${PLAN_BOUNDS.hiddenPerDayMax} hidden quests per day.`,
      ),
    );
  }
  if (plan.questions.length > PLAN_BOUNDS.questionCardsPerDayMax * days) {
    issues.push(
      issue(
        'TOO_MANY_QUESTIONS',
        'questions',
        `At most ${PLAN_BOUNDS.questionCardsPerDayMax} question cards per day.`,
      ),
    );
  }
  if ((plan.wakeTriggers?.length ?? 0) > 2 * days) {
    issues.push(
      issue('TOO_MANY_WAKE_TRIGGERS', 'wakeTriggers', 'At most 2 mid-day wake triggers per day.'),
    );
  }
  if (plan.nudges && plan.nudges.length > 0) {
    const primaryDay = plan.forDates[0];
    const perDay = new Map<string, number>();
    for (const nudge of plan.nudges) {
      const day = nudge.day ?? primaryDay;
      perDay.set(day, (perDay.get(day) ?? 0) + 1);
    }
    for (const [day, count] of perDay) {
      if (count > BUDGETS.nudgesPerDay) {
        issues.push(
          issue(
            'TOO_MANY_NUDGES',
            'nudges',
            `At most ${BUDGETS.nudgesPerDay} nudges per day (${day} has ${count}).`,
          ),
        );
      }
    }
  }
  if (quests.length === 0 && !['rest', 'recovery'].includes(plan.dayType)) {
    issues.push(issue('EMPTY_PLAN', 'quests', 'A non-rest day with zero quests is not a plan.'));
  }

  // --- Per-quest bounds ------------------------------------------------------
  let totalEffort = 0;
  let pSum = 0;
  const modeIntensityCap = MODES.intensityCap[mode];
  const stakesCap = MODES.stakesCap[mode];

  const checkQuest = (q: PlannedQuest, path: string) => {
    totalEffort += q.effortMin;
    pSum += q.predictedP;

    if (q.intensity > modeIntensityCap) {
      issues.push(
        issue(
          'INTENSITY_MODE_CAP',
          `${path}.intensity`,
          `Intensity ${q.intensity} exceeds the ${mode} cap of ${modeIntensityCap}.`,
        ),
      );
    }
    if (q.stakes.level > stakesCap) {
      issues.push(
        issue(
          'STAKES_CAP',
          `${path}.stakes.level`,
          `Stakes level ${q.stakes.level} exceeds the ${mode} cap of ${stakesCap}.`,
        ),
      );
    }
    if (q.kind === 'interrupt') {
      if (
        q.timer.type !== 'start_within' ||
        (q.timer.minutes ?? Infinity) > PLAN_BOUNDS.interruptTimerMaxMin
      ) {
        issues.push(
          issue(
            'INTERRUPT_TIMER',
            `${path}.timer`,
            `Interrupts must start within ${PLAN_BOUNDS.interruptTimerMaxMin} minutes.`,
          ),
        );
      }
      if ((q.timer.minutes ?? 0) < PLAN_BOUNDS.interruptTimerMinMin) {
        issues.push(
          issue(
            'INTERRUPT_TIMER',
            `${path}.timer`,
            `Interrupt timer under ${PLAN_BOUNDS.interruptTimerMinMin} minute.`,
          ),
        );
      }
      if (q.effortMin > PLAN_BOUNDS.interruptEffortMaxMin) {
        issues.push(
          issue(
            'INTERRUPT_EFFORT',
            `${path}.effortMin`,
            `Interrupt effort must be ≤ ${PLAN_BOUNDS.interruptEffortMaxMin} minutes.`,
          ),
        );
      }
      if (q.intensity > PLAN_BOUNDS.interruptIntensityMax) {
        issues.push(
          issue(
            'INTERRUPT_INTENSITY',
            `${path}.intensity`,
            `Interrupt intensity must be ≤ ${PLAN_BOUNDS.interruptIntensityMax}.`,
          ),
        );
      }
    }
    if (q.timer.type === 'start_within') {
      const m = q.timer.minutes ?? 0;
      if (m < PLAN_BOUNDS.startWithinMinMin || m > PLAN_BOUNDS.startWithinMaxMin) {
        issues.push(
          issue(
            'START_WITHIN_BOUNDS',
            `${path}.timer.minutes`,
            `start_within must be ${PLAN_BOUNDS.startWithinMinMin}–${PLAN_BOUNDS.startWithinMaxMin} minutes.`,
          ),
        );
      }
    } else if (q.timer.type === 'finish_by' && q.timer.minutes !== undefined) {
      if (
        q.timer.minutes < PLAN_BOUNDS.finishByMinMin ||
        q.timer.minutes > PLAN_BOUNDS.finishByMaxMin
      ) {
        issues.push(
          issue(
            'FINISH_BY_BOUNDS',
            `${path}.timer.minutes`,
            `finish_by must be ${PLAN_BOUNDS.finishByMinMin}–${PLAN_BOUNDS.finishByMaxMin} minutes.`,
          ),
        );
      }
    }
  };

  plan.dungeons.forEach((d, i) => {
    d.floors.forEach((q, j) => checkQuest(q, `dungeons[${i}].floors[${j}]`));
    checkQuest(d.bossFloor, `dungeons[${i}].bossFloor`);
  });
  plan.quests.forEach((q, i) => checkQuest(q, `quests[${i}]`));

  // A multi-day script is not one pooled budget: every date needs its own
  // playable content and must independently fit the same daily limits.
  const primaryDay = plan.forDates[0];
  for (const day of plan.forDates) {
    const dayDungeons = plan.dungeons.filter((d) => (d.day ?? primaryDay) === day);
    const dayQuests = [
      ...dayDungeons.flatMap((d) => [...d.floors, d.bossFloor]),
      ...plan.quests.filter((q) => (q.day ?? primaryDay) === day),
    ];
    if (dayDungeons.length > 1) {
      issues.push(
        issue('TOO_MANY_DUNGEONS', 'dungeons', `At most one dungeon is allowed on ${day}.`),
      );
    }
    if (dayQuests.length === 0 && !['rest', 'recovery'].includes(plan.dayType)) {
      issues.push(issue('EMPTY_DAY', 'forDates', `No quests were authored for ${day}.`));
      continue;
    }
    if (dayQuests.length > PLAN_BOUNDS.questsPerDayMax) {
      issues.push(issue('TOO_MANY_QUESTS', 'quests', `Too many quests on ${day}.`));
    }
    const dayEffort = dayQuests.reduce((sum, q) => sum + q.effortMin, 0);
    if (dayEffort > MODES.effortCap[mode]) {
      issues.push(issue('EFFORT_CAP', 'quests', `Effort on ${day} exceeds the ${mode} daily cap.`));
    }
    const dayMeanP = dayQuests.reduce((sum, q) => sum + q.predictedP, 0) / dayQuests.length;
    const target = MODES.targetCompletion[mode];
    const lo = target - MODES.predictedBand.minus;
    const hi = target + MODES.predictedBand.plus;
    if (dayMeanP < lo || dayMeanP > hi) {
      issues.push(
        issue(
          'PREDICTED_P_BAND',
          'quests.predictedP',
          `Mean predicted completion on ${day} is outside the ${mode} band.`,
        ),
      );
    }
    const dayQuestions = plan.questions.filter((q) => (q.day ?? primaryDay) === day).length;
    if (dayQuestions > PLAN_BOUNDS.questionCardsPerDayMax) {
      issues.push(issue('TOO_MANY_QUESTIONS', 'questions', `Too many question cards on ${day}.`));
    }
  }

  // --- Day-level aggregates ---------------------------------------------------
  const effortCap = MODES.effortCap[mode] * days;
  if (totalEffort > effortCap) {
    issues.push(
      issue(
        'EFFORT_CAP',
        'quests',
        `Total effort ${totalEffort}min exceeds the ${mode} cap of ${effortCap}min.`,
      ),
    );
  }
  if (quests.length > 0) {
    const meanP = pSum / quests.length;
    const target = MODES.targetCompletion[mode];
    const lo = target - MODES.predictedBand.minus;
    const hi = target + MODES.predictedBand.plus;
    if (meanP < lo || meanP > hi) {
      issues.push(
        issue(
          'PREDICTED_P_BAND',
          'quests.predictedP',
          `Mean predicted completion ${meanP.toFixed(2)} is outside the ${mode} band [${lo.toFixed(2)}, ${hi.toFixed(2)}] (target ${target}).`,
        ),
      );
    }
  }

  // --- Copy rules --------------------------------------------------------------
  for (const { path, text } of copyScanTargets(plan)) {
    if (ALL_CAPS_RE.test(text)) {
      issues.push(
        issue('COPY_ALL_CAPS', path, `All-caps word (4+ letters) in "${text.slice(0, 60)}".`),
      );
    }
    if (EMOJI_RE.test(text)) {
      issues.push(issue('COPY_EMOJI', path, 'Emoji are not allowed in plan copy.'));
    }
    if (persona === 'default' && text.includes('!')) {
      issues.push(
        issue('COPY_EXCLAMATION', path, 'The default persona does not use exclamation marks.'),
      );
    }
    const words = text.trim().split(/\s+/).filter(Boolean);
    if (
      words.length > PLAN_BOUNDS.systemLineMaxWords &&
      /lines\.|quests\[|bossFloor|floors/.test(path) &&
      /lines\./.test(path)
    ) {
      issues.push(
        issue(
          'LINE_TOO_LONG',
          path,
          `System line exceeds ${PLAN_BOUNDS.systemLineMaxWords} words.`,
        ),
      );
    }
  }

  // --- New stats / titles caps ---------------------------------------------------
  const newStats = (plan.worldChanges ?? []).filter((w) => w.kind === 'new_stat').length;
  const createdRecently = ctx.statsCreatedInLast7d ?? 0;
  const totalStats = ctx.totalStats ?? PLAN_BOUNDS.initialStatCount;
  if (newStats > 1 || (newStats > 0 && createdRecently > 0)) {
    issues.push(
      issue(
        'NEW_STAT_CADENCE',
        'worldChanges',
        `At most one new stat per 7 days (already ${createdRecently} in the window).`,
      ),
    );
  }
  if (totalStats + newStats > PLAN_BOUNDS.newStatsTotalMax) {
    issues.push(
      issue(
        'NEW_STAT_CAP',
        'worldChanges',
        `At most ${PLAN_BOUNDS.newStatsTotalMax} stats total (have ${totalStats}).`,
      ),
    );
  }
  const newTitles = (plan.worldChanges ?? []).filter((w) => w.kind === 'new_title').length;
  if (newTitles > PLAN_BOUNDS.newTitlesPerDay * days) {
    issues.push(
      issue(
        'NEW_TITLE_CAP',
        'worldChanges',
        `At most ${PLAN_BOUNDS.newTitlesPerDay} new title(s) per day.`,
      ),
    );
  }

  // --- Anti-repetition (embeddings, with lexical fallback) ------------------------
  for (const { quest: q, path } of planQuestEntries(plan)) {
    const precomputed = ctx.questSimilarityScores?.[path];
    if (precomputed !== undefined) {
      if (precomputed >= PLAN_BOUNDS.antiRepetitionCosineMax) {
        issues.push(
          issue(
            'ANTI_REPETITION',
            `quest(${q.key})`,
            `Quest too similar to something from the recent past (cosine ${precomputed.toFixed(2)} ≥ ${PLAN_BOUNDS.antiRepetitionCosineMax}).`,
          ),
        );
      }
      continue;
    }
    if (!ctx.recentQuestSummaries || ctx.recentQuestSummaries.length === 0) continue;
    const candidate = normalizeForSimilarity(`${q.title} ${q.objective}`);
    for (const recent of ctx.recentQuestSummaries) {
      const sim = cosineSimilarity(candidate, normalizeForSimilarity(recent));
      if (sim >= PLAN_BOUNDS.antiRepetitionCosineMax) {
        issues.push(
          issue(
            'ANTI_REPETITION',
            `quest(${q.key})`,
            `Quest too similar to something from the recent past (cosine ${sim.toFixed(2)} ≥ ${PLAN_BOUNDS.antiRepetitionCosineMax}).`,
          ),
        );
      }
    }
  }

  // --- Safety floor --------------------------------------------------------------
  const safety = checkPlanSafety(plan, ctx);
  for (const f of safety) {
    issues.push(issue(f.code, f.path, f.message));
  }

  return { ok: issues.length === 0, issues };
}
