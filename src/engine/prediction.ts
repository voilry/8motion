/**
 * Prediction scoring (agent.md 11.10, plan.md 6.3).
 * After close, compare what the AI expected vs what happened — per quest
 * and day level. Errors feed the digest and calibration.
 */

export type QuestOutcomeLabel = 'completed' | 'partial' | 'failed';

export const OUTCOME_VALUE: Record<QuestOutcomeLabel, number> = {
  completed: 1,
  partial: 0.5,
  failed: 0,
};

export interface QuestPredictionScore {
  questKey: string;
  predicted: number;
  actual: number;
  /** signed error: actual − predicted */
  error: number;
  absoluteError: number;
}

export function scoreQuestPrediction(
  questKey: string,
  predicted: number,
  outcome: QuestOutcomeLabel,
): QuestPredictionScore {
  const p = Math.min(1, Math.max(0, predicted));
  const actual = OUTCOME_VALUE[outcome];
  const error = actual - p;
  return { questKey, predicted: p, actual, error, absoluteError: Math.abs(error) };
}

export interface DayPredictionSummary {
  meanAbsoluteError: number;
  bias: number; // mean signed error: negative = AI overestimates
  predictedCompletion: number;
  actualCompletion: number;
  dayError: number;
  quests: QuestPredictionScore[];
}

export function summarizeDay(
  predictedCompletion: number,
  quests: Array<{ questKey: string; predicted: number; outcome: QuestOutcomeLabel }>,
): DayPredictionSummary {
  const scores = quests.map((q) => scoreQuestPrediction(q.questKey, q.predicted, q.outcome));
  const mae = scores.length === 0 ? 0 : scores.reduce((a, s) => a + s.absoluteError, 0) / scores.length;
  const bias = scores.length === 0 ? 0 : scores.reduce((a, s) => a + s.error, 0) / scores.length;
  const actualCompletion = scores.length === 0 ? 0 : scores.reduce((a, s) => a + s.actual, 0) / scores.length;
  return {
    meanAbsoluteError: mae,
    bias,
    predictedCompletion,
    actualCompletion,
    dayError: actualCompletion - predictedCompletion,
    quests: scores,
  };
}
