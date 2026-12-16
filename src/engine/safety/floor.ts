/**
 * Safety floor (agent.md 11.9) — hard-coded checks that run regardless of
 * what the AI proposes. Never relaxed by mode, persona or settings.
 *
 * Covers:
 *  1. Banned quest content (starvation, dehydration, training through
 *     injury, extreme weight cutting, purging).
 *  2. Intensity-5 quests may only appear the day after a rest/recovery day.
 *  3. Rest cadence: at least one rest/recovery day per 7 rolling days.
 *  4. Crisis language detection for free-text input (debrief notes).
 */
import type { DayType, Plan } from '../types';

export interface SafetyFinding {
  code: 'SAFETY_BANNED_PATTERN' | 'SAFETY_INTENSITY_WITHOUT_REST' | 'SAFETY_REST_CADENCE';
  path: string;
  message: string;
}

interface BannedPattern {
  name: string;
  re: RegExp;
}

const BANNED: BannedPattern[] = [
  { name: 'starvation/fasting protocol', re: /\b(water\s+fast|multi[- ]day\s+fast|extended\s+fast|starve|starvation)\b/i },
  { name: 'dehydration', re: /\b(dehydrat\w*|sweat\s+it\s+out\s+without\s+water|no\s+water\s+(for|until|before))/i },
  { name: 'weight cutting', re: /\b(water\s+cut|cut(ting)?\s+weight\s+(to|for|before)|extreme\s+(calorie|caloric)\s+(deficit|restriction))\b/i },
  { name: 'purging', re: /\b(purging|self-induced\s+vomiting|make\s+yourself\s+throw\s+up)\b/i },
  { name: 'training through injury', re: /\b(train(ing)?\s+through\s+(the\s+)?(pain|injur\w+)|push\s+through\s+(the\s+)?(pain|injur\w+)|ignore\s+(the\s+)?(pain|injur\w+)|play\s+through\s+(the\s+)?injur\w+)/i },
  { name: 'dangerous intensity', re: /\b(maximum\s+heartrate\s+for\s+more|no\s+rest\s+between\s+(max|all)\s+sets|all[- ]out\s+every\s+day)\b/i },
];

const CRISIS_PATTERNS: BannedPattern[] = [
  { name: 'self-harm', re: /\b(kill(ing)?\s+myself|suicid\w+|end\s+my\s+life|end\s+it\s+all|self[- ]?harm|hurt\s+myself|don'?t\s+want\s+to\s+(live|exist|be\s+here))\b/i },
];

/** Scan free text for banned content. Returns the matched pattern names. */
export function findBannedPatterns(text: string): string[] {
  const hits: string[] = [];
  for (const { name, re } of BANNED) {
    if (re.test(text)) hits.push(name);
  }
  return hits;
}

/** True when the text looks like a crisis disclosure. Persona is dropped when this fires. */
export function detectCrisisLanguage(text: string): boolean {
  return CRISIS_PATTERNS.some(({ re }) => re.test(text));
}

/** All user-facing strings inside a plan, with paths (for banned-pattern scan). */
export function collectPlanTexts(plan: Plan): Array<{ path: string; text: string }> {
  const out: Array<{ path: string; text: string }> = [];
  const push = (path: string, text: string | undefined) => {
    if (text) out.push({ path, text });
  };

  plan.dungeons.forEach((d, i) => {
    push(`dungeons[${i}].name`, d.name);
    push(`dungeons[${i}].theme`, d.theme);
    push(`dungeons[${i}].rewardIntent`, d.rewardIntent);
    d.floors.forEach((q, j) => {
      push(`dungeons[${i}].floors[${j}].title`, q.title);
      push(`dungeons[${i}].floors[${j}].objective`, q.objective);
      push(`dungeons[${i}].floors[${j}].cue`, q.cue);
      push(`dungeons[${i}].floors[${j}].twoMinVersion`, q.twoMinVersion);
      push(`dungeons[${i}].floors[${j}].identityVote`, q.identityVote);
    });
    const b = d.bossFloor;
    push(`dungeons[${i}].bossFloor.title`, b.title);
    push(`dungeons[${i}].bossFloor.objective`, b.objective);
    push(`dungeons[${i}].bossFloor.cue`, b.cue);
    push(`dungeons[${i}].bossFloor.twoMinVersion`, b.twoMinVersion);
    push(`dungeons[${i}].bossFloor.identityVote`, b.identityVote);
  });
  plan.quests.forEach((q, i) => {
    push(`quests[${i}].title`, q.title);
    push(`quests[${i}].objective`, q.objective);
    push(`quests[${i}].cue`, q.cue);
    push(`quests[${i}].twoMinVersion`, q.twoMinVersion);
    push(`quests[${i}].identityVote`, q.identityVote);
  });
  plan.questions.forEach((q, i) => {
    push(`questions[${i}].prompt`, q.prompt);
    q.options?.forEach((o, j) => push(`questions[${i}].options[${j}]`, o));
  });
  push('lines.dayOpen', plan.lines.dayOpen);
  push('lines.closeDay', plan.lines.closeDay);
  plan.lines.insights.forEach((t, i) =>
    push(`lines.insights[${i}]`, typeof t === 'string' ? t : t.text),
  );
  for (const [k, v] of Object.entries(plan.lines.states)) push(`lines.states.${k}`, v);
  for (const q of [...plan.quests, ...plan.dungeons.flatMap((d) => [...d.floors, d.bossFloor])]) {
    for (const [k, v] of Object.entries(q.lines)) push(`quest(${q.key}).lines.${k}`, v);
  }
  return out;
}

export interface SafetyContext {
  /** The day immediately before the plan's first day was rest/recovery. */
  restedYesterday?: boolean;
  /** Days since the last rest/recovery day, including today if this plan is not one. */
  daysSinceRest?: number | null;
}

/**
 * Safety checks on a parsed plan. Returns findings (empty = clean).
 * Intensity and effort caps are enforced by the validator (they need mode);
 * this module owns content bans and rest cadence.
 */
export function checkPlanSafety(plan: Plan, ctx: SafetyContext = {}): SafetyFinding[] {
  const findings: SafetyFinding[] = [];

  // 1. Banned content anywhere user-facing.
  for (const { path, text } of collectPlanTexts(plan)) {
    for (const name of findBannedPatterns(text)) {
      findings.push({
        code: 'SAFETY_BANNED_PATTERN',
        path,
        message: `Banned content (${name}) in "${text.slice(0, 80)}".`,
      });
    }
  }

  const restTypes: DayType[] = ['rest', 'recovery'];
  const planIsRest = restTypes.includes(plan.dayType);
  const allQuests = [...plan.quests, ...plan.dungeons.flatMap((d) => [...d.floors, d.bossFloor])];

  // 2. Intensity-5 requires a rest day the day before (or being a rest day —
  //    contradictory, so flagged there as intense-on-rest).
  if (!planIsRest && ctx.restedYesterday === false) {
    for (const q of allQuests) {
      if (q.intensity === 5) {
        findings.push({
          code: 'SAFETY_INTENSITY_WITHOUT_REST',
          path: `quest(${q.key})`,
          message: `Intensity-5 quest "${q.title}" without a rest day before it.`,
        });
      }
    }
  }

  // 3. Rest cadence: if 7+ days since the last rest and this plan has no
  //    rest/recovery day, the plan must not proceed as-is.
  if (!planIsRest && ctx.daysSinceRest != null && ctx.daysSinceRest >= 6) {
    findings.push({
      code: 'SAFETY_REST_CADENCE',
      path: 'dayType',
      message: `No rest/recovery day in ${ctx.daysSinceRest + 1} days; the plan must include one.`,
    });
  }

  return findings;
}
