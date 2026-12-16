/**
 * Awakening content — the fixed copy for the onboarding scenes.
 *
 * Five cryptic fixed prompts (agent.md T6.2), the mode and persona voice
 * previews, and the permission unlock frames. Sentence case throughout;
 * nothing here ships in ALL CAPS (design.md 16).
 */

export interface AssessmentQuestion {
  /** The prompt is the storage key for the answer in the draft. */
  prompt: string;
  kind: 'choice' | 'text';
  options?: string[];
  placeholder?: string;
}

export const ASSESSMENT_QUESTIONS: AssessmentQuestion[] = [
  {
    prompt: 'What do you reach for when you should be doing the thing?',
    kind: 'choice',
    options: ['My phone', 'The fridge', 'Another tab', 'Nothing in particular'],
  },
  {
    prompt: 'When do you have the most honest energy?',
    kind: 'choice',
    options: ['Early morning', 'Midday', 'Late night', 'It moves around'],
  },
  {
    prompt: 'What did you start and never finish?',
    kind: 'text',
    placeholder: 'The half-built thing, the course, the instrument…',
  },
  {
    prompt: 'How are you actually sleeping?',
    kind: 'choice',
    options: ['Enough', 'Not enough', 'I refuse to track it'],
  },
  {
    prompt: 'What would future-you thank you for?',
    kind: 'text',
    placeholder: 'The one change that matters…',
  },
];

export interface ModeOption {
  value: 'standard' | 'hard' | 'no_mercy';
  name: string;
  line: string;
}

export const MODE_OPTIONS: ModeOption[] = [
  {
    value: 'standard',
    name: 'Standard',
    line: 'A fair fight. A missed day costs that day.',
  },
  {
    value: 'hard',
    name: 'Hard',
    line: 'Banked gains take a cut. Two in three is the bar.',
  },
  {
    value: 'no_mercy',
    name: 'No Mercy',
    line: 'Misses cut deep and can drop a rank. Half done is the bar.',
  },
];

export const MODE_LOCK_LINE =
  'Hard and No Mercy lock for 7 days once chosen. Dropping down waits; going up is instant.';

export interface PersonaOption {
  value: 'default' | 'sarcastic' | 'cute';
  name: string;
  preview: string;
}

export const PERSONA_OPTIONS: PersonaOption[] = [
  {
    value: 'default',
    name: 'The System',
    preview: 'Yesterday expired unclaimed. Today’s ledger is open.',
  },
  {
    value: 'sarcastic',
    name: 'Sarcastic',
    preview: 'Oh good, you’re awake. The quests were hoping.',
  },
  {
    value: 'cute',
    name: 'Cute',
    preview: 'hey you. one small thing at a time, okay? we go again.',
  },
];

export interface PermissionScene {
  /** Key used in draft.permissionStates. */
  key: 'usage' | 'battery' | 'notifications' | 'health';
  /** The unlock name, said the way the System says it. */
  name: string;
  title: string;
  body: string;
  /** True when this build has no native path, so Allow can never grant. */
  unavailableInBuild: boolean;
}

export const PERMISSION_SCENES: PermissionScene[] = [
  {
    key: 'usage',
    name: 'Sight',
    title: 'The System wants to see.',
    body: 'Usage access. Which apps, how long, when. It plans around the truth instead of your best intentions.',
    unavailableInBuild: true,
  },
  {
    key: 'battery',
    name: 'Awake',
    title: 'The System wants to stay awake.',
    body: 'A battery exemption, so the day can close itself at your time. Best effort — every phone decides for itself.',
    unavailableInBuild: true,
  },
  {
    key: 'notifications',
    name: 'Voice',
    title: 'The System wants to speak.',
    body: 'The plan going live, the morning reveal, and a nudge if a day goes unclosed. Nothing else.',
    unavailableInBuild: false,
  },
  {
    key: 'health',
    name: 'Body',
    title: 'The System wants to feel the day.',
    body: 'Steps, sleep and workouts. Plans that argue with your body lose. Read from Health Connect, kept on this phone.',
    unavailableInBuild: true,
  },
];
