import { vectorCosine } from './vector';

export const TAG_LABELS = [
  'injury',
  'fatigue',
  'low_energy',
  'motivation',
  'travel',
  'sick',
  'stress',
  'social',
  'sleep',
  'focus',
] as const;
export type EmbeddingTag = (typeof TAG_LABELS)[number];

export const TAG_PROTOTYPES: Record<EmbeddingTag, string[]> = {
  injury: ['my knee hurts after running', 'a sprain or physical injury', 'muscle or joint pain'],
  fatigue: [
    'I feel exhausted after exercise',
    'physical fatigue and heavy legs',
    'worn out and drained',
  ],
  low_energy: [
    'I have no energy today',
    'feeling depleted and sluggish',
    'too little energy to start',
  ],
  motivation: [
    'I cannot get motivated',
    'procrastinating and avoiding the task',
    'reluctant to begin',
  ],
  travel: [
    'travelling away from home',
    'an airport flight or long journey',
    'living out of a suitcase',
  ],
  sick: ['I am ill with a fever', 'cold flu or nausea symptoms', 'staying home sick'],
  stress: [
    'feeling stressed and overwhelmed',
    'anxious about too much pressure',
    'work stress is piling up',
  ],
  social: [
    'spending time with friends',
    'a conversation or social gathering',
    'meeting family or community',
  ],
  sleep: ['bad sleep and waking at night', 'insomnia or a short night', 'sleep schedule and rest'],
  focus: [
    'deep concentration without distraction',
    'focused work and attention',
    'entering a flow state',
  ],
};

const TAG_THRESHOLDS: Record<EmbeddingTag, number> = {
  injury: 0.54,
  fatigue: 0.54,
  low_energy: 0.56,
  motivation: 0.56,
  travel: 0.58,
  sick: 0.56,
  stress: 0.56,
  social: 0.58,
  sleep: 0.56,
  focus: 0.58,
};

const KEYWORDS: Record<EmbeddingTag, RegExp[]> = {
  injury: [
    /\binjur(?:y|ed)\b/i,
    /\bknee\b/i,
    /\bsprain(?:ed)?\b/i,
    /\bpulled (?:a )?muscle\b/i,
    /\b(?:joint|muscle) (?:pain|ache)\b/i,
  ],
  fatigue: [
    /\bfatigue[ds]?\b/i,
    /\bexhausted\b/i,
    /\bdrained\b/i,
    /\btired\b/i,
    /\bfelt off\b/i,
    /\bheavy legs\b/i,
  ],
  low_energy: [/\b(?:no|low) energy\b/i, /\bsluggish\b/i, /\bdepleted\b/i],
  motivation: [
    /\bunmotivated\b/i,
    /\bno motivation\b/i,
    /\bprocrastinat(?:e|ed|ing)\b/i,
    /\bavoid(?:ed|ing) (?:the )?(?:task|work)\b/i,
  ],
  travel: [/\btravel(?:ing|ling|ed|led)?\b/i, /\bairport\b/i, /\bflight\b/i, /\bhotel\b/i],
  sick: [/\bsick\b/i, /\bill\b/i, /\bfever\b/i, /\bflu\b/i, /\bnausea\b/i, /\bcold symptoms\b/i],
  stress: [/\bstress(?:ed|ful)?\b/i, /\boverwhelmed\b/i, /\banxious\b/i, /\banxiety\b/i],
  social: [/\bfriends?\b/i, /\bfamily\b/i, /\bsocial\b/i, /\bparty\b/i, /\bconversation\b/i],
  sleep: [
    /\bsleep(?:ing|less)?\b/i,
    /\bslept\b/i,
    /\binsomnia\b/i,
    /\bwoke (?:up )?(?:at|through)\b/i,
  ],
  focus: [
    /\bfocus(?:ed|ing)?\b/i,
    /\bconcentrat(?:e|ed|ing)\b/i,
    /\bdeep work\b/i,
    /\bflow state\b/i,
  ],
};

export function keywordTags(text: string): EmbeddingTag[] {
  return TAG_LABELS.filter((tag) => KEYWORDS[tag].some((pattern) => pattern.test(text)));
}

export function thresholdForTag(tag: EmbeddingTag): number {
  return TAG_THRESHOLDS[tag];
}

/** Nearest prototype per label; no single-label winner-take-all suppression. */
export class PrototypeTagger {
  private prototypes: Promise<{ tag: EmbeddingTag; vector: Float32Array }[]> | null = null;

  constructor(private readonly embed: (text: string) => Promise<Float32Array>) {}

  async tag(text: string): Promise<string[]> {
    const explicit = new Set<string>(keywordTags(text));
    const input = await this.embed(text);
    this.prototypes ??= Promise.all(
      TAG_LABELS.flatMap((tag) =>
        TAG_PROTOTYPES[tag].map(async (prototype) => ({
          tag,
          vector: await this.embed(prototype),
        })),
      ),
    );
    const scores = new Map<EmbeddingTag, number>();
    for (const prototype of await this.prototypes) {
      const score = vectorCosine(input, prototype.vector);
      scores.set(prototype.tag, Math.max(scores.get(prototype.tag) ?? -1, score));
    }
    for (const tag of TAG_LABELS) {
      if ((scores.get(tag) ?? -1) >= TAG_THRESHOLDS[tag]) explicit.add(tag);
    }
    return TAG_LABELS.filter((tag) => explicit.has(tag));
  }
}
