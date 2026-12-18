import { parsePlan } from '../engine/plan/schema';
import {
  planQuestEntries,
  validatePlan,
  type ValidationResult,
  type ValidatorContext,
} from '../engine/plan/validate';
import { questIndexText } from './indexing';
import type { Intelligence } from './types';

/**
 * ORT is async while the semantic validator is deliberately pure/synchronous.
 * Precompute one recent maximum per quest, then run the same validator path.
 * Any adapter failure returns to the existing lexical recent-summary check.
 */
export async function validatePlanWithIntelligence(
  input: unknown,
  ctx: ValidatorContext,
  intelligence: Intelligence,
  now?: number,
): Promise<ValidationResult> {
  const parsed = parsePlan(input);
  if (!parsed.success) return validatePlan(input, ctx);
  try {
    const entries = planQuestEntries(parsed.plan);
    const scores = await Promise.all(
      entries.map(async ({ quest, path }) => ({
        path,
        score: await intelligence.similarityToRecent(
          questIndexText(quest.title, quest.objective),
          'quest',
          14,
          now,
        ),
      })),
    );
    return validatePlan(input, {
      ...ctx,
      questSimilarityScores: Object.fromEntries(scores.map((entry) => [entry.path, entry.score])),
    });
  } catch {
    return validatePlan(input, ctx);
  }
}
