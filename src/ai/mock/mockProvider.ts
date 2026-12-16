/**
 * Mock provider: a ChatClient that plays the role of the remote model
 * offline. Detects the task from the user message and answers with the
 * right terminal tool call, built deterministically. This is what makes the
 * whole app playable without an API key (settings → provider = mock).
 */
import type { ChatClient } from '../agent/loop';
import type { ChatRequest, ChatResult } from '../provider/types';
import { generateMockPlan } from './mockPlanner';
import type { Mode, Persona } from '../../engine/types';

const usage = { promptTokens: 420, completionTokens: 210, totalTokens: 630 };
const resultOf = (tool: string, args: unknown): ChatResult => ({
  content: null,
  toolCalls: [
    {
      id: `mock-${Date.now()}-1`,
      type: 'function',
      function: { name: tool, arguments: JSON.stringify(args) },
    },
  ],
  finishReason: 'tool_calls',
  usage,
  model: 'mock',
});

const norm = (s: string | undefined) =>
  s
    ?.toLowerCase()
    .replace(/[^a-z_]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
const MODE_RE = /mode\s*:\s*([a-zA-Z_ ]+)/i;
const PERSONA_RE = /persona\s*:\s*([a-zA-Z_ ]+)/i;
const DATES_RE = /(?:Days to plan|Plan dates):\s*([0-9-]{10}(?:,\s*[0-9-]{10})*)/;

const localDate = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

const tomorrowLocal = () => {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  return localDate(date);
};

function personaFrom(text: string): Persona {
  const raw = norm(PERSONA_RE.exec(text)?.[1]);
  return raw === 'sarcastic' || raw === 'cute' ? raw : 'default';
}
function modeFrom(text: string): Mode {
  const raw = norm(MODE_RE.exec(text)?.[1]);
  if (raw === 'hard') return 'hard';
  if (raw === 'no_mercy' || raw === 'nomercy') return 'no_mercy';
  return 'standard';
}

const mockAwakeningStats = [
  {
    name: 'Deep Focus',
    description: 'Uninterrupted single-task depth',
    evidence: ['quest category deep_work'],
  },
  {
    name: 'Keeper of Promises',
    description: 'Does what was committed, visibly',
    evidence: ['completion rate', 'streak days'],
  },
  {
    name: 'Early Mover',
    description: 'Wins the morning before it gets loud',
    evidence: ['morning quest completions'],
  },
];

const mockSet = {
  name: 'The Dawn Mile',
  theme: 'first steps and thresholds',
  items: [
    {
      name: 'Ember Anklet',
      rarity: 'common',
      flavor: 'Worn on the first stride.',
      source: 'streak',
    },
    {
      name: 'First Light Sigil',
      rarity: 'common',
      flavor: 'For finishing before sunrise.',
      source: 'milestone',
    },
    {
      name: 'Threshold Cord',
      rarity: 'rare',
      flavor: 'Tied to the door you finally walked through.',
      source: 'achievement',
    },
    {
      name: 'Gloam Lantern',
      rarity: 'rare',
      flavor: 'For the hour before the world wakes.',
      source: 'gate',
    },
    { name: 'Mile of Dawn', rarity: 'epic', flavor: 'The first honest mile.', source: 'gate' },
    {
      name: 'Sunrise Ascendant',
      rarity: 'legendary',
      flavor: 'Thirty mornings. No misses. The sun approves.',
      source: 'streak',
    },
  ],
};

function mockAmendment(userMessage: string): Record<string, unknown> | null {
  const questLine = userMessage.match(
    /^- ([a-z0-9_-]+)(?: \(BOSS\))? \[[^\]]+\] (\d+)m intensity (\d)/m,
  );
  if (!questLine) return null;
  const [, key, minutesRaw] = questLine;
  const minutes = Number(minutesRaw);
  if (minutes <= 10 || key === undefined)
    return { ops: [{ op: 'rescope_day' }], rationale: 'Mock: day is unsalvageable.' };
  return {
    ops: [{ op: 'shrink_effort', quest_key: key, minutes: Math.max(5, Math.floor(minutes * 0.6)) }],
    rationale: 'Mock amendment: trimming the biggest commitment to fit a rough day.',
  };
}

export const mockProvider: ChatClient = {
  async chat(req: ChatRequest): Promise<ChatResult> {
    // Match the task in the latest user turn, not the static system prompt,
    // which may also contain the words “mode”, “persona” and “plan”.
    const userText = req.messages
      .filter((message) => message.role === 'user')
      .map((m) => (typeof m.content === 'string' ? m.content : ''))
      .join('\n');

    if (userText.includes('Days to plan:')) {
      const dates = DATES_RE.exec(userText)?.[1]?.split(/,\s*/) ?? [tomorrowLocal()];
      const plan = generateMockPlan({
        forDates: dates,
        mode: modeFrom(userText),
        persona: personaFrom(userText),
      });
      return resultOf('submit_plan', plan);
    }

    if (userText.includes('waking to the System')) {
      const requestedDates = DATES_RE.exec(userText)?.[1]?.split(/,\s*/) ?? [tomorrowLocal()];
      const plan = generateMockPlan({
        forDates: requestedDates,
        mode: modeFrom(userText),
        persona: personaFrom(userText),
      });
      return resultOf('submit_awakening', {
        profile_markdown:
          'A capable person who has tried many systems and dropped them all. Skeptical of ceremony, responsive to stakes, better in the morning than they admit. Wants a structure that holds without nagging and a witness to the work. The letter shows someone preparing for a harder season and wanting company inside it.',
        needs_map: [
          {
            area: 'Competence',
            weight: 0.35,
            confidence: 0.4,
            evidence: 'chose hardest quests in assessment',
          },
          {
            area: 'Autonomy',
            weight: 0.25,
            confidence: 0.4,
            evidence: 'pushed back on prescriptive questions',
          },
          {
            area: 'Belonging',
            weight: 0.2,
            confidence: 0.3,
            evidence: 'mentioned isolation once, obliquely',
          },
          {
            area: 'Meaning',
            weight: 0.2,
            confidence: 0.4,
            evidence: 'letter: wants work to matter',
          },
        ],
        stats: mockAwakeningStats,
        set: mockSet,
        plan,
      });
    }

    if (userText.includes('Weekly review')) {
      return resultOf('submit_review', {
        patterns_markdown:
          'Strong mornings, soft afternoons. Deep work lands before 11:00; after lunch, only admin and movement tasks clear. Social plans on the calendar crowd out training twice — anchor one fixed session. Scrolling spikes on days with no completion before noon; a single morning win prevents the slide. Weekly pattern is stable across the last two weeks.',
        notes: 'Mock weekly review.',
      });
    }

    if (userText.includes('It is mid-day')) {
      const amendment = mockAmendment(userText);
      if (amendment) return resultOf('amend_plan', amendment);
      return {
        content: 'No amendment needed.',
        toolCalls: [],
        finishReason: 'stop',
        usage,
        model: 'mock',
      };
    }

    // Generic fallback: a terse in-character line.
    return {
      content: 'Understood. The ledger notes it.',
      toolCalls: [],
      finishReason: 'stop',
      usage,
      model: 'mock',
    };
  },
};
