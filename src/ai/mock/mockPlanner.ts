/**
 * Deterministic mock planner.
 *
 * Produces validator-passing plans for any mode/persona from seed. The whole
 * app is playable on this without a network or API key. Determinism matters:
 * same (dates, mode, persona, seed) → identical plan.
 */
import type {
  LocalDate,
  Mode,
  Persona,
  Plan,
  PlannedQuest,
  PlannedQuest as Quest,
} from '../../engine/types';
import { MODES } from '../../engine/constants';
import { rngFromString, deterministicId } from '../../engine/rng';

export interface MockPlanOptions {
  forDates: LocalDate[];
  mode: Mode;
  persona: Persona;
  /** Defaults to a seed derived from dates+mode+persona. */
  seed?: string;
  now?: number;
}

const pick = <T>(rand: () => number, arr: readonly T[]): T => arr[Math.floor(rand() * arr.length)]!;

interface QuestTemplate {
  title: string;
  objective: string;
  unit: string;
  value: number;
  effortMin: number;
  difficulty: 1 | 2 | 3 | 4 | 5;
  intensity: 1 | 2 | 3 | 4 | 5;
  category: string;
  needTag: string;
  identityVote: string;
  cue: string;
  twoMinVersion: string;
}

const FLOOR_TEMPLATES: readonly QuestTemplate[] = [
  { title: 'Walk before the world wakes', objective: 'Walk 15 minutes before 08:30', unit: 'minutes', value: 15, effortMin: 15, difficulty: 1, intensity: 2, category: 'movement', needTag: 'health', identityVote: 'A man who moves first', cue: 'Right after you wake', twoMinVersion: 'Step outside for two minutes' },
  { title: 'Ten quiet pages', objective: 'Read ten pages of the current book', unit: 'pages', value: 10, effortMin: 20, difficulty: 1, intensity: 1, category: 'reading', needTag: 'competence', identityVote: 'A person who feeds their mind', cue: 'With morning coffee', twoMinVersion: 'Open the book and read one page' },
  { title: 'Clear the mind dump', objective: 'Write three pages by hand, stream of consciousness', unit: 'pages', value: 3, effortMin: 20, difficulty: 2, intensity: 2, category: 'writing', needTag: 'meaning', identityVote: 'Someone who thinks on paper', cue: 'Before opening any screen', twoMinVersion: 'Write for two minutes' },
  { title: 'One real conversation', objective: 'Have one unhurried conversation with someone you like', unit: 'conversation', value: 1, effortMin: 20, difficulty: 2, intensity: 1, category: 'connection', needTag: 'belonging', identityVote: 'A person people can rely on', cue: 'During the afternoon slump', twoMinVersion: 'Send the two-line check-in' },
  { title: 'Strength session', objective: 'Forty minutes of resistance training', unit: 'minutes', value: 40, effortMin: 45, difficulty: 3, intensity: 3, category: 'movement', needTag: 'health', identityVote: 'A body worth living in', cue: 'Right after work', twoMinVersion: 'Put on shoes and do one set' },
  { title: 'Inbox to zero', objective: 'Process the inbox to empty, two minutes per message max', unit: 'messages', value: 30, effortMin: 20, difficulty: 2, intensity: 2, category: 'admin', needTag: 'order', identityVote: 'A person whose systems hold', cue: 'After the deep work block', twoMinVersion: 'Archive five emails' },
  { title: 'Practice the thing', objective: 'Thirty minutes of deliberate practice on the skill that matters', unit: 'minutes', value: 30, effortMin: 30, difficulty: 3, intensity: 3, category: 'practice', needTag: 'competence', identityVote: 'Someone in deliberate pursuit', cue: 'Same time as yesterday', twoMinVersion: 'Set up the practice space' },
  { title: 'Cook a real meal', objective: 'Cook an actual meal instead of ordering', unit: 'meal', value: 1, effortMin: 30, difficulty: 2, intensity: 1, category: 'health', needTag: 'health', identityVote: 'Someone who feeds themselves well', cue: 'When hunger hits around six', twoMinVersion: 'Chop one vegetable' },
  { title: 'Ship the small thing', objective: 'Finish one task small enough to embarrass yourself if it slipped', unit: 'task', value: 1, effortMin: 15, difficulty: 1, intensity: 1, category: 'deep_work', needTag: 'competence', identityVote: 'A finisher of small things', cue: 'First task after coffee', twoMinVersion: 'Open the task and read it' },
];

const BOSS_TEMPLATES: readonly QuestTemplate[] = [
  { title: 'Ship the section intro', objective: 'Write and submit the full intro section', unit: 'section', value: 1, effortMin: 30, difficulty: 4, intensity: 4, category: 'deep_work', needTag: 'competence', identityVote: 'A finisher', cue: 'After lunch', twoMinVersion: 'Write the first bad sentence' },
  { title: 'The hard conversation', objective: 'Have the conversation you have been avoiding', unit: 'conversation', value: 1, effortMin: 20, difficulty: 4, intensity: 3, category: 'connection', needTag: 'belonging', identityVote: 'Someone who does not flinch', cue: 'Early, before doubt wakes up', twoMinVersion: 'Write the opening line' },
  { title: 'Finish the thing', objective: 'Bring the oldest open task to done', unit: 'task', value: 1, effortMin: 30, difficulty: 3, intensity: 3, category: 'deep_work', needTag: 'competence', identityVote: 'A closer', cue: 'After the deep work block', twoMinVersion: 'Open the dreaded file' },
  { title: 'The honest review', objective: 'Review the month and write down three honest numbers', unit: 'review', value: 1, effortMin: 25, difficulty: 3, intensity: 2, category: 'admin', needTag: 'competence', identityVote: 'Someone who looks at the real numbers', cue: 'Sunday evening', twoMinVersion: 'Open the spreadsheet' },
  { title: 'Teach it to keep it', objective: 'Explain one thing you learned this week to another person', unit: 'conversation', value: 1, effortMin: 20, difficulty: 3, intensity: 2, category: 'connection', needTag: 'competence', identityVote: 'Someone who shares the map', cue: 'After dinner', twoMinVersion: 'Message the person first' },
];

const SETUP_TEMPLATES: readonly QuestTemplate[] = [
  { title: 'Lay out the desk', objective: 'Clear the desk and set out notebook and water tonight', unit: 'time', value: 1, effortMin: 5, difficulty: 1, intensity: 1, category: 'setup', needTag: 'order', identityVote: 'A person who prepares', cue: 'Before bed', twoMinVersion: 'Move one object' },
  { title: 'Charge the phone in another room', objective: 'Put the phone charger across the room', unit: 'time', value: 1, effortMin: 5, difficulty: 1, intensity: 1, category: 'setup', needTag: 'order', identityVote: 'Someone who guards their mornings', cue: 'Before getting into bed', twoMinVersion: 'Pick up the charger' },
  { title: 'Stage tomorrow', objective: 'Put tomorrow\'s clothes and shoes where you will trip over them', unit: 'time', value: 1, effortMin: 5, difficulty: 1, intensity: 1, category: 'setup', needTag: 'order', identityVote: 'A person who removes friction', cue: 'Before bed', twoMinVersion: 'Put out the shoes' },
];

const MODE_P: Record<Mode, [number, number, number, number]> = {
  standard: [0.85, 0.7, 0.6, 0.95],
  hard: [0.7, 0.55, 0.5, 0.8],
  no_mercy: [0.6, 0.45, 0.4, 0.75],
};

const PERSONA_DAY_OPEN: Record<Persona, string> = {
  default: 'The ledger opens. One day stands between you and the work.',
  sarcastic: 'Another dawn, another chance to be adequate. The day is watching.',
  cute: 'hey you. fresh page. small brave steps today, okay?',
};
const PERSONA_CLOSE: Record<Persona, string> = {
  default: 'The day closes. What was done, was done.',
  sarcastic: 'Another day survived. Marginally heroic.',
  cute: 'day done. rest now, hero.',
};

function personaLine(persona: Persona, kind: 'on_time' | 'dodged' | 'boss_clear', context: string): string {
  switch (kind) {
    case 'on_time':
      return persona === 'cute' ? 'look at you go' : persona === 'sarcastic' ? 'Adequate. Again.' : 'Done. Logged.';
    case 'dodged':
      return persona === 'cute' ? 'a miss, but we bounce' : persona === 'sarcastic' ? 'Fascinating. Anyway.' : 'Noted. Tomorrow has terms.';
    case 'boss_clear':
      return persona === 'cute' ? 'boss down. look at you.' : persona === 'sarcastic' ? 'Astonishing. Voluntary progress, witnessed.' : 'Dungeon cleared. Noted.';
  }
}

function makeQuest(
  t: QuestTemplate,
  key: string,
  kind: Plan['quests'][number]['kind'],
  predictedP: number,
  stakesLevel: number,
  salt: string,
): PlannedQuest {
  return {
    key,
    kind,
    title: t.title,
    objective: t.objective,
    target: { value: t.value, unit: t.unit },
    timer: { type: 'finish_by', minutes: Math.max(30, t.effortMin * 4) },
    difficulty: t.difficulty as Quest['difficulty'],
    rewardMultiplier: kind === 'boss' ? 1.2 : 1,
    stakes: { level: Math.min(3, Math.max(0, Math.round(stakesLevel))) as 0 | 1 | 2 | 3, kind: stakesLevel > 0 ? 'xp' : 'none' },
    cue: t.cue,
    twoMinVersion: t.twoMinVersion,
    identityVote: t.identityVote,
    needTag: t.needTag,
    effortMin: t.effortMin,
    intensity: t.intensity,
    category: t.category,
    verification: { kind: 'self' },
    predictedP,
    lines: { on_time: personaLine('default', 'on_time', salt), boss_clear: personaLine('default', 'boss_clear', salt) },
  };
}

export function generateMockPlan(options: MockPlanOptions): Plan {
  const { forDates, mode, persona } = options;
  if (forDates.length === 0) throw new Error('forDates must not be empty');
  const seed = options.seed ?? `${forDates.join(',')}:${mode}:${persona}`;
  if (forDates.length > 1) {
    // Generate a fresh script for each date, then scope every runtime item to
    // its day. Local keys may repeat across days; compiler ids include the day.
    const daily = forDates.map((date) =>
      generateMockPlan({ ...options, forDates: [date], seed: `${seed}:${date}` }),
    );
    const first = daily[0]!;
    return {
      ...first,
      planId: deterministicId('plan', seed),
      forDates,
      generatedAt: options.now ?? Date.now(),
      dungeons: daily.flatMap((p) =>
        p.dungeons.map((d) => ({ ...d, day: p.forDates[0]! })),
      ),
      quests: daily.flatMap((p) => p.quests.map((q) => ({ ...q, day: p.forDates[0]! }))),
      sealed: daily.flatMap((p) => p.sealed.map((ev) => ({ ...ev, day: p.forDates[0]! }))),
      questions: daily.flatMap((p) => p.questions.map((q) => ({ ...q, day: p.forDates[0]! }))),
      memoryNotes: [`Plan for ${forDates.join(' and ')} built from the mock planner.`],
    };
  }
  const rand = rngFromString(seed);
  const stakesCap = MODES.stakesCap[mode];
  const [pFloor, pFloor2, pBoss, pSetup] = MODE_P[mode];

  const f1 = pick(rand, FLOOR_TEMPLATES);
  const remaining = FLOOR_TEMPLATES.filter((t) => t !== f1);
  const f2 = pick(rand, remaining);
  const boss = pick(rand, BOSS_TEMPLATES);

  const dungeons = [
    {
      key: 'dungeon-1',
      name: pick(rand, ['The Heavy Morning', 'The Quiet Forge', 'The Long Corridor', 'The Deep Work']),
      rank: 'D' as const,
      theme: pick(rand, ['salt and early light', 'dust and coffee', 'rain on glass', 'paper and pine']),
      window: { start: '06:00', end: '12:00' },
      floors: [
        makeQuest(f1, 'floor-1', 'normal', pFloor, Math.min(1, stakesCap), 'a'),
        makeQuest(f2, 'floor-2', 'normal', pFloor2, Math.min(1, stakesCap), 'b'),
      ],
      bossFloor: makeQuest(boss, 'boss-1', 'boss', pBoss, Math.min(2, stakesCap), 'c'),
      failureOutcome: (mode === 'standard' ? 'reopen_smaller' : 'rank_cost') as 'reopen_smaller' | 'rank_cost',
      rewardIntent: 'A taste of what the manuscript wants to be',
    },
  ];

  const setupQuest = makeQuest(pick(rand, SETUP_TEMPLATES), 'quest-setup-1', 'setup', pSetup, 0, 'd');

  // Enforce the mode's effort cap by scaling efforts proportionally.
  const effortCap = MODES.effortCap[mode];
  const allQuests = [...dungeons[0].floors, dungeons[0].bossFloor, setupQuest];
  const total = allQuests.reduce((a, q) => a + q.effortMin, 0);
  if (total > effortCap) {
    const scale = effortCap / total;
    for (const q of allQuests) {
      q.effortMin = Math.max(5, Math.floor(q.effortMin * scale));
    }
  }
  const lines = {
    dayOpen: PERSONA_DAY_OPEN[persona],
    closeDay: PERSONA_CLOSE[persona],
    insights: [
      {
        text: 'The first completed quest is behind you; the rest are lighter.',
        evidence: { kind: 'total_completions_gte' as const, count: 1 },
      },
    ],
    states: { streak_kept: 'The chain holds.' },
  };

  return {
    version: 1,
    planId: deterministicId('plan', seed),
    forDates,
    generatedAt: options.now ?? Date.now(),
    source: 'mock',
    mode,
    persona,
    dayType: 'normal',
    focusNeed: 'health',
    dungeons,
    quests: [setupQuest],
    sealed: [
      {
        id: deterministicId('sealed', seed, 'hidden-1'),
        type: 'hidden_quest',
        payloadRef: 'boss-1',
        condition: { leaf: 'floors_done_before', time: '15:00' },
        window: { start: '12:00', end: '20:00' },
        maxFires: 1,
      },
    ],
    rules: [],
    questions: [
      {
        key: 'q-energy',
        type: 'single',
        prompt: 'How was your energy today?',
        options: ['Low', 'Steady', 'High'],
        targetFile: 'user/patterns.md',
        reason: 'learning: daily energy curve',
      },
    ],
    lines,
    gateTheme: 'The Quiet Archive',
    marketStock: [],
    wakeTriggers: [],
    nudges: [],
    predictedCompletion: MODES.targetCompletion[mode],
    memoryNotes: [`Plan for ${forDates[0]} built from the mock planner.`],
  };
}
