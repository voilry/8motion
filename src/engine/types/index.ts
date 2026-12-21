/**
 * Domain types — the shared vocabulary of the engine.
 *
 * Rules:
 * - Pure TypeScript. No React Native / Expo imports anywhere in src/engine.
 * - Dates are local `YYYY-MM-DD` strings; timestamps are epoch milliseconds.
 * - Types here describe the *domain*. Persistence shapes live in src/data
 *   (Phase 3); view shapes live in the UI layer.
 */

export type EpochMs = number;
/** Local calendar date, `YYYY-MM-DD`. */
export type LocalDate = string;
/** Local wall-clock time, `HH:mm` (24h). */
export type LocalTime = string;

// ---------------------------------------------------------------------------
// Modes, personas, world
// ---------------------------------------------------------------------------

export type Mode = 'standard' | 'hard' | 'no_mercy';
export type Persona = 'default' | 'sarcastic' | 'cute';
export type WorldPhase = 'awakening' | 'calibration' | 'growth' | 'plateau' | 'maintenance';
export type DayType = 'normal' | 'boss' | 'recovery' | 'rest' | 'catch_up';
export type DayState = 'planned' | 'active' | 'closed' | 'auto_closed' | 'missed';
export type UserState =
  'active' | 'idle' | 'scrolling' | 'in_quest' | 'resting' | 'sleeping' | 'away';

export type Rank = 'E' | 'D' | 'C' | 'B' | 'A' | 'S';
export type Rarity = 'common' | 'rare' | 'epic' | 'legendary';

// ---------------------------------------------------------------------------
// Condition AST (agent.md 10.3)
// ---------------------------------------------------------------------------

export type ConditionLeaf =
  | { leaf: 'time_between'; from: LocalTime; to: LocalTime }
  | { leaf: 'random_window'; from: LocalTime; to: LocalTime; seed: string }
  | { leaf: 'quest_state'; questId: string; state: QuestState }
  | { leaf: 'floors_done_before'; time: LocalTime }
  | { leaf: 'streak_gte'; n: number }
  | { leaf: 'day_type_is'; dayType: DayType }
  | { leaf: 'idle_minutes_gte'; n: number }
  | { leaf: 'user_state_in'; states: UserState[] }
  | { leaf: 'scroll_minutes_gte'; n: number; windowMin: number; categories: string[] }
  | { leaf: 'completed_count_gte'; n: number }
  | { leaf: 'tag_present'; tag: string }
  | { leaf: 'mode_is'; mode: Mode };

export type Condition =
  | { kind: 'all'; children: Condition[] }
  | { kind: 'any'; children: Condition[] }
  | { kind: 'not'; child: Condition }
  | ConditionLeaf;

// ---------------------------------------------------------------------------
// Quests
// ---------------------------------------------------------------------------

export type QuestKind = 'normal' | 'boss' | 'hidden' | 'interrupt' | 'setup';
export type QuestState =
  | 'sealed'
  | 'offered'
  | 'accepted'
  | 'in_progress'
  | 'completed'
  | 'partial'
  | 'declined'
  | 'expired'
  | 'rerolled';
export type TimerType = 'start_within' | 'finish_by';
export type VerificationKind = 'self' | 'usage' | 'health';

export interface QuestTarget {
  value: number;
  unit: string;
}

export interface QuestTimer {
  type: TimerType;
  /** Minutes. For start_within: deadline from offer. For finish_by: minutes from start. */
  minutes?: number;
  /** Wall-clock deadline for finish_by (local HH:mm). */
  atClockTime?: LocalTime;
}

export interface VerificationSpec {
  kind: VerificationKind;
  /** health: e.g. 'steps' | 'sleep_minutes' | 'exercise_minutes' */
  metric?: string;
  /** health/usage threshold the quest verifies against */
  minValue?: number;
  windowDays?: number;
}

export interface Stakes {
  /** 0 none … 3 heavy. Capped per mode by the validator. */
  level: 0 | 1 | 2 | 3;
  kind: 'none' | 'xp' | 'gold' | 'streak';
}

/** Reply tags for pre-written lines, picked by the reply picker (11.10). */
export type ReplyTag =
  | 'boss_clear'
  | 'personal_best'
  | 'streak_n'
  | 'on_time'
  | 'late'
  | 'partial'
  | 'dodged'
  | 'generic';

export type ReplyLines = Partial<Record<ReplyTag, string>>;

export interface PlannedQuest {
  /** AI-assigned handle unique within its plan day (used by conditions/rules). */
  key: string;
  /** Standalone quest date; dungeon floors inherit their dungeon's day. */
  day?: LocalDate;
  kind: QuestKind;
  title: string;
  objective: string;
  target: QuestTarget;
  timer: QuestTimer;
  /** 1..5 */
  difficulty: 1 | 2 | 3 | 4 | 5;
  /** 0.8..1.2 */
  rewardMultiplier: number;
  stakes: Stakes;
  cue: string;
  twoMinVersion: string;
  identityVote: string;
  needTag: string;
  effortMin: number;
  /** 1..5 */
  intensity: 1 | 2 | 3 | 4 | 5;
  category: string;
  verification: VerificationSpec;
  /** AI's own estimate of completion probability, 0..1 */
  predictedP: number;
  lines: ReplyLines;
}

// ---------------------------------------------------------------------------
// Dungeons
// ---------------------------------------------------------------------------

export type DungeonState =
  | 'locked'
  | 'discovered'
  | 'open'
  | 'entered'
  | 'floor_cleared'
  | 'boss'
  | 'cleared'
  | 'collapsed'
  | 'abandoned';

export type DungeonFailureOutcome = 'reopen_smaller' | 'rank_cost';

export interface DungeonPlan {
  key: string;
  /** Date within Plan.forDates; omitted means the first plan day. */
  day?: LocalDate;
  name: string;
  rank: Rank;
  theme: string;
  entryCondition?: Condition;
  /** Local window the dungeon is open, HH:mm bounds on the day. */
  window: { start: LocalTime; end: LocalTime };
  floors: PlannedQuest[];
  bossFloor: PlannedQuest;
  failureOutcome: DungeonFailureOutcome;
  /** AI flavor text for the reward; numbers are code-owned. */
  rewardIntent: string;
}

// ---------------------------------------------------------------------------
// Sealed events, rules, questions
// ---------------------------------------------------------------------------

export type SealedEventType = 'hidden_quest' | 'interrupt' | 'random_event' | 'question';

export interface SealedEvent {
  id: string;
  /** Date within Plan.forDates; omitted means the first plan day. */
  day?: LocalDate;
  type: SealedEventType;
  /** Id of the quest/question this event reveals. */
  payloadRef: string;
  condition: Condition;
  /** Local window within which the event may fire. */
  window: { start: LocalTime; end: LocalTime };
  maxFires: number;
}

export type RuleAction =
  | { type: 'reveal'; questKey: string }
  | { type: 'shrink' }
  | { type: 'add_two_min'; questKey: string }
  | { type: 'set_day_type'; dayType: DayType };

export interface ContingencyRule {
  id: string;
  condition: Condition;
  action: RuleAction;
}

export type QuestionType = 'single' | 'multi' | 'slider' | 'ranking' | 'text';

export interface QuestionCardPlan {
  key: string;
  /** Date within Plan.forDates; omitted means the first plan day. */
  day?: LocalDate;
  type: QuestionType;
  prompt: string;
  options?: string[];
  min?: number;
  max?: number;
  /** Memory file the answer feeds, e.g. 'user/profile.md'. */
  targetFile: string;
  reason: string;
}

// ---------------------------------------------------------------------------
// Plan
// ---------------------------------------------------------------------------

export type PlanSource = 'ai' | 'fallback' | 'mock';

export type MarketItemKind =
  | 'streak_shield'
  | 'quest_reroll'
  | 'rest_pass'
  | 'xp_boost'
  | 'cooldown_lift'
  | 'shard_exchange'
  | 'access';

export interface MarketItemPlan {
  id: string;
  name: string;
  kind: MarketItemKind;
  blurb?: string;
}

export type WorldChangeProposal =
  | { kind: 'new_stat'; name: string; description: string; evidence: string[] }
  | {
      kind: 'new_set';
      name: string;
      theme: string;
      size: number;
      items: { name: string; rarity: Rarity }[];
    }
  | { kind: 'new_title'; name: string; description: string; evidence: string }
  | { kind: 'class_change'; newClass: string; reason: string };

export interface WakeTrigger {
  id: string;
  reason: string;
  condition: Condition;
}

/**
 * Plan-authored nudge (agent.md 15.2): a single sentence delivered at a local
 * time, bounded by the daily nudge budget and quiet hours at runtime.
 */
export interface PlanNudge {
  key: string;
  /** Date within Plan.forDates; omitted means the first plan day. */
  day?: LocalDate;
  at: LocalTime;
  text: string;
}

/** Code-checkable evidence for an insight claim (agent.md T7.8). */
export type InsightEvidence =
  | { kind: 'completions_before'; time: LocalTime; minCount: number }
  | { kind: 'category_completion'; category: string; minRate: number; minSamples: number }
  | { kind: 'streak_gte'; days: number }
  | { kind: 'total_completions_gte'; count: number };

/**
 * An insight candidate. Plain strings are kept for older plans but carry no
 * evidence and are never surfaced; structured candidates show only when code
 * verifies their evidence against stored data.
 */
export type InsightCandidate =
  | string
  | { text: string; evidence: InsightEvidence };

export interface DayLines {
  dayOpen: string;
  closeDay: string;
  /** Candidate insight lines; surfaced only when their evidence holds. */
  insights: InsightCandidate[];
  /** Named system lines for states (e.g. 'streak_kept', 'day_closed'). */
  states: Record<string, string>;
}

export interface Plan {
  version: 1;
  planId: string;
  forDates: LocalDate[];
  generatedAt: EpochMs;
  source: PlanSource;
  mode: Mode;
  persona: Persona;
  dayType: DayType;
  focusNeed?: string;
  dungeons: DungeonPlan[];
  /** Standalone quests (setup, interrupts, hidden non-sealed references). */
  quests: PlannedQuest[];
  sealed: SealedEvent[];
  rules: ContingencyRule[];
  questions: QuestionCardPlan[];
  lines: DayLines;
  gateTheme?: string;
  marketStock?: MarketItemPlan[];
  worldChanges?: WorldChangeProposal[];
  wakeTriggers?: WakeTrigger[];
  /** Optional plan-authored nudges; code enforces budget, quiet hours and timing. */
  nudges?: PlanNudge[];
  /** Day-level predicted completion, 0..1, scored later against reality. */
  predictedCompletion: number;
  memoryNotes: string[];
}

// ---------------------------------------------------------------------------
// World state (stats, titles, codex, wallet, progress)
// ---------------------------------------------------------------------------

export interface Stat {
  id: string;
  name: string;
  description: string;
  evidence: string[];
  value: number;
  createdAt: EpochMs;
}

export interface StatEvent {
  id: string;
  statId: string;
  delta: number;
  source: string;
  at: EpochMs;
}

export interface Title {
  id: string;
  name: string;
  description: string;
  evidence: string;
  earnedAt: EpochMs;
}

export interface CodexSet {
  id: string;
  name: string;
  theme: string;
  /** Code-capped to 6..12. */
  size: number;
  state: 'locked' | 'active' | 'completed';
  completionReward?: string;
}

export interface CodexItem {
  id: string;
  setId: string;
  name: string;
  rarity: Rarity;
  flavor: string;
  hint?: string;
  hidden: boolean;
  earnedAt?: EpochMs;
  source?: string;
}

export interface Wallet {
  xp: number;
  gold: number;
  keys: number;
  shards: number;
}

export type InventoryKind =
  'streak_shield' | 'quest_reroll' | 'rest_pass' | 'xp_boost' | 'cooldown_lift';

export type Inventory = Partial<Record<InventoryKind, number>>;

export interface GateState {
  pullsTotal: number;
  pityRare: number;
  pityEpic: number;
  pityLegendary: number;
  bannerId?: string;
}

export interface Progress {
  level: number;
  /** XP accumulated inside the current level. */
  xpIntoLevel: number;
  streak: number;
  bestStreak: number;
  /** Local date of the last day the app was opened. */
  lastOpenedDate: LocalDate | null;
  shields: number;
  worldPhase: WorldPhase;
  weeksSinceStat: number;
  mode: Mode;
  persona: Persona;
  /** Hard/No Mercy cannot be lowered until this instant. */
  modeLockedUntil?: EpochMs;
  /** Week key (ISO week) of the last rank-drop, to enforce 1 drop/week. */
  rankDroppedWeek?: string;
}

// ---------------------------------------------------------------------------
// Digest (input to the nightly run)
// ---------------------------------------------------------------------------

export interface QuestOutcome {
  questKey: string;
  kind: QuestKind;
  state: QuestState;
  category: string;
  needTag: string;
  difficulty: number;
  effortMin: number;
  intensity: number;
  predictedP: number;
  /** 1 quest completed? fractional for partial credit. */
  completion: number;
  startedAt?: EpochMs;
  endedAt?: EpochMs;
  timerType: TimerType;
  onTime?: boolean;
}

export interface UsageDigest {
  screenMinutes: number;
  unlocks: number;
  byCategory: Record<string, number>;
  longestSessionMin: number;
}

export interface HealthDigest {
  steps?: number;
  sleepMinutes?: number;
  exerciseMinutes?: number;
  workouts?: number;
}

export interface DayDigest {
  date: LocalDate;
  dayType: DayType;
  outcomes: QuestOutcome[];
  questsDone: number;
  questsTotal: number;
  predictionError: number;
  /** Only present when the user permitted sharing. */
  usage?: UsageDigest;
  health?: HealthDigest;
  /** Free text from the close window, already tagged on device. */
  note?: string;
  noteTags?: string[];
  mood?: string;
  daysMissed: number;
  streakAtClose: number;
  levelAtClose: number;
  mode: Mode;
  persona: Persona;
  penaltiesApplied: { xp: number; gold: number };
  budgetsUsed: Record<string, number>;
  modeNote?: string;
}
