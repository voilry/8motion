/**
 * Every tuning number in the engine lives here (agent.md section 10.2 and 11).
 * No magic numbers elsewhere in src/engine. Defaults are the proposed values
 * from the docs; change them here, nowhere else.
 *
 * Sources: agent.md 11.1-11.10 (economy), 10.2 (validator bounds), 11.7 (budgets).
 */

export const LEVELS = {
  /** xpToNext(level) = round(base + slope * level^exponent) */
  base: 60,
  slope: 45,
  exponent: 1.25,
  /** Rank bands: [minLevel] inclusive. S has no upper cap. */
  rankBands: [
    { rank: 'E', minLevel: 1 },
    { rank: 'D', minLevel: 10 },
    { rank: 'C', minLevel: 20 },
    { rank: 'B', minLevel: 35 },
    { rank: 'A', minLevel: 55 },
    { rank: 'S', minLevel: 80 },
  ] as const,
} as const;

export const REWARDS = {
  /** Base xp by quest difficulty 1..5. Gold is half the xp, rounded. */
  baseXpByDifficulty: [10, 20, 35, 55, 80] as const,
  /** Reward multiplier bounds the AI may set. */
  multiplierMin: 0.8,
  multiplierMax: 1.2,
  /** Streak bonus: +2% xp per consecutive closed day, capped at +30%. */
  streakBonusPerDay: 0.02,
  streakBonusCap: 0.3,
  /** Partial completion pays this fraction of base. */
  partialFraction: 0.5,
  /** Rank-up overflow xp carries into the next level. */
} as const;

export const STAKES = {
  /** Per level: fraction of the quest's base (no-streak) xp/gold reward. */
  rewardFractionPerLevel: 0.25,
} as const;

export const ROLL = {
  /** normal / bonus / critical; must sum with normal + bonus <= 1. */
  normal: 0.8,
  bonus: 0.17,
  critical: 0.03,
  bonusGoldExtra: 0.5, // +50% gold on bonus
  bonusKeyChance: 0.25, // chance of 1 key on bonus
  criticalGoldExtra: 1.0, // +100% gold
  criticalXpExtra: 0.25, // +25% xp
  // critical always grants 1 key
} as const;

export const KEYS = {
  perBossFloor: 1,
  perQuests: 3, // 1 key per 3 completed quests; counter carries across days
} as const;

export const GATES = {
  pullCost: 3,
  /** Base odds; pity overrides when counters fill. */
  odds: { common: 0.7, rare: 0.25, epic: 0.04, legendary: 0.01 },
  /** Pity thresholds: rare-or-better by pull N, epic by N, legendary at N. */
  pityRareAt: 10,
  pityEpicAt: 40,
  pityLegendaryAt: 90,
  /** Shards granted when a duplicate of each rarity is pulled. */
  shardsPerDuplicate: { common: 1, rare: 3, epic: 8, legendary: 20 } as const,
  /** Guaranteed pick cost in shards at the shop. */
  shopCost: { rare: 15, epic: 40, legendary: 100 } as const,
} as const;

export const MARKET = {
  /** Code-owned gold prices for the default utility stock (agent.md 11.4). */
  price: {
    streak_shield: 120,
    quest_reroll: 60,
    rest_pass: 150,
    xp_boost: 80,
    cooldown_lift: 50,
  } as const,
  /** Gold price of one shard in the shard-exchange listing. */
  shardExchangeGold: 30,
  /** Multiplier a used xp_boost applies to that day's quest xp. */
  xpBoostMultiplier: 1.25,
  /** Interrupt cooldown a fired interrupt sets (after-accept default). */
  interruptCooldownOnFireMin: 45,
} as const;

export const MODES = {
  /** Target completion the AI plans toward. */
  targetCompletion: { standard: 0.75, hard: 0.6, no_mercy: 0.5 } as const,
  /** Allowed band around the target (minus, plus). */
  predictedBand: { minus: 0.15, plus: 0.1 } as const,
  /** Per-missed-day cut of banked xp/gold. */
  penaltyPerDay: { standard: 0, hard: 0.1, no_mercy: 0.2 } as const,
  /** Weekly cap on the above, as a fraction of banked totals. */
  penaltyWeeklyCap: { standard: 0, hard: 0.25, no_mercy: 0.4 } as const,
  /** Vetoes per week. */
  vetoesPerWeek: { standard: 3, hard: 1, no_mercy: 0 } as const,
  /** Stakes level cap per mode (0..3). */
  stakesCap: { standard: 1, hard: 2, no_mercy: 3 } as const,
  /** Intensity cap per mode (1..5). */
  intensityCap: { standard: 4, hard: 5, no_mercy: 5 } as const,
  /** Total daily effort caps (sum of effort_min). */
  effortCap: { standard: 90, hard: 150, no_mercy: 200 } as const,
  /** Hard/No Mercy lock-in when lowering (raising is instant). */
  lockInDays: 7,
  /** Rank slip: at most one rank per penalty batch and one per week (No Mercy). */
  rankSlipMaxPerBatch: 1,
  rankSlipMaxPerWeek: 1,
} as const;

export const BUDGETS = {
  interruptsPerDay: 2,
  nudgesPerDay: 4,
  questionCardsPerDay: 2,
  midDayWakesPerDay: 2,
  /** Interrupt cooldowns after resolution. */
  interruptCooldownAfterDeclineMin: 90,
  interruptCooldownAfterAcceptMin: 45,
  /** Quiet hours (local). During quiet hours timers pause and nothing pings. */
  quietHoursStart: '22:00',
  quietHoursEnd: '07:00',
} as const;

export const PLAN_BOUNDS = {
  activeDungeonsPerDay: 1,
  floorsPerDungeonMin: 2,
  floorsPerDungeonMax: 5,
  questsPerDayMax: 8,
  interruptsPerDayMax: 2,
  interruptTimerMinMin: 1,
  interruptTimerMaxMin: 10,
  interruptEffortMaxMin: 5,
  interruptIntensityMax: 3,
  hiddenPerDayMax: 2,
  questionCardsPerDayMax: 2,
  startWithinMinMin: 5,
  startWithinMaxMin: 240,
  finishByMinMin: 2,
  finishByMaxMin: 720,
  newStatsPerWeek: 1,
  newStatsTotalMax: 6,
  initialStatCount: 3,
  codexSetMin: 6,
  codexSetMax: 12,
  newTitlesPerDay: 1,
  titleMaxChars: 40,
  objectiveMaxChars: 140,
  systemLineMaxWords: 12,
  antiRepetitionCosineMax: 0.85,
  antiRepetitionLookbackDays: 14,
} as const;

export const SAFETY = {
  /** At least one recovery/rest day per rolling 7 days; planner must force it. */
  restCadenceDays: 7,
} as const;

export const TAPER = {
  /** gameyWeight by world phase (11.8). */
  gameyWeight: {
    awakening: 1.0,
    calibration: 1.0,
    growth: 0.8,
    plateau: 0.6,
    maintenance: 0.4,
  } as const,
} as const;

export const DEFAULTS = {
  dayBoundaryHour: 4,
  planLengthDays: 1 as 1 | 2,
  planLengthOptions: [1, 2] as const,
  completeDayTime: '21:30',
  morningRevealTime: '07:00',
  quietHours: { start: '22:00', end: '07:00' },
  /** Off by default (agent.md 15.3); enabling it is an explicit choice. */
  autoRun: false,
  mode: 'standard' as const,
  persona: 'default' as const,
  haptics: true,
  sound: false,
} as const;
