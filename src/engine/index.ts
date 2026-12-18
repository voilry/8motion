/**
 * Engine public surface. Everything here is pure TypeScript — no React
 * Native or Expo imports (enforced by ESLint).
 */
export * from './types';
export * from './constants';
export * from './clock';
export { createEngine, initialEngineState } from './facade';
export type {
  Engine,
  EngineDeps,
  EngineState,
  CloseDayQuest,
  CloseDayResult,
  LedgerEntry,
} from './facade';
export { TypedEventBus } from './events';
export type { EngineEvents } from './events';
export { transitionDay, reconcileMissedDays, canTransitionDay, IllegalTransition } from './day/machine';
export {
  transitionQuest,
  canTransitionQuest,
  expireOpenQuests,
  questDeadline,
  questTimeLeftMs,
  isQuestExpired,
  addAwakeMinutes,
  IllegalQuestTransition,
  type QuietHours,
} from './quest/machine';
export {
  transitionDungeon,
  canTransitionDungeon,
  dungeonFailureOutcome,
  IllegalDungeonTransition,
} from './dungeon/machine';
export { parsePlan, planJsonSchema } from './plan/schema';
export { validatePlan } from './plan/validate';
export type { ValidationIssue, ValidationResult, ValidatorContext } from './plan/validate';
export { compilePlan, CompileError, extractWatchRules } from './plan/compile';
export type { CompiledPlan, CompiledQuest, CompiledDungeon, CompiledSealedEvent, WatchRule } from './plan/compile';
export { generateFallbackPlan } from './plan/fallback';
export { evaluateCondition, timeInWindow } from './conditions';
export type { ConditionContext } from './conditions';
export { xpToNext, rankForLevel, applyXp, questReward, nextStreak } from './economy/progression';
export { rollCompletion, keysForCompletion } from './economy/roll';
export { pull as gatePull, INITIAL_PITY, shardsForDuplicate, shopPickCost, canAffordPick, PULL_COST_KEYS } from './economy/gates';
export type { PityState, PullResult } from './economy/gates';
export { applyMissedDays, canLowerMode, lockExpiryFor } from './economy/penalties';
export type { PenaltyInput, PenaltyResult } from './economy/penalties';
export {
  freshBudget,
  rolloverIfNewDay,
  canSpend,
  spend,
  recordInterruptOutcome,
  remaining,
  DAILY_CAPS,
} from './budgets';
export { pickReply, STREAK_ANNOUNCE_AT } from './replies/picker';
export { scoreQuestPrediction, summarizeDay } from './prediction';
export type { QuestOutcomeLabel, DayPredictionSummary } from './prediction';
export { checkPlanSafety, detectCrisisLanguage, findBannedPatterns } from './safety/floor';
export { gameyWeightFor, shouldCelebrateRoll, shouldFireGameyEvent } from './world/taper';
export { mulberry32, rngFromString, deterministicId } from './rng';
