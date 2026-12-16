/**
 * User-editable profile memory (the letter and the named goals).
 * The letter is stored verbatim and every explicit rewrite creates an
 * immutable archive entry; goals remain a short list of at most two lines.
 */
import type { MemoryFs } from '../ai/memory/fs';
import { archiveLetter } from '../ai/memory/letters';
import { appDayOf } from '../engine/clock';

const GOALS_PATH = 'user/goals.md';
const LETTER_PATH = 'user/letter.md';
const GOALS_HEADER =
  '<!-- description: The goals the user named at onboarding and since. -->\n# Goals\n\n';
const MAX_GOALS = 2;

function parseGoals(markdown: string): string[] {
  return markdown
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith('- '))
    .map((line) => line.slice(2).trim())
    .filter(Boolean)
    .slice(0, MAX_GOALS);
}

export async function readGoals(fs: MemoryFs): Promise<string[]> {
  try {
    return parseGoals(await fs.read(GOALS_PATH));
  } catch {
    return [];
  }
}

export async function writeGoals(fs: MemoryFs, goals: string[]): Promise<string[]> {
  const cleaned = goals.map((goal) => goal.trim().slice(0, 160)).filter(Boolean).slice(0, MAX_GOALS);
  const body = cleaned.length > 0 ? cleaned.map((goal) => `- ${goal}`).join('\n') : '- (to be discovered)';
  await fs.write(GOALS_PATH, `${GOALS_HEADER}${body}\n`);
  return cleaned;
}

export async function readLetter(fs: MemoryFs): Promise<string> {
  try {
    return await fs.read(LETTER_PATH);
  } catch {
    return '';
  }
}

/** Saves the current letter and archives the exact text as a dated version. */
export async function writeLetter(fs: MemoryFs, letter: string, now: Date = new Date()): Promise<void> {
  if (letter.length > 8000) throw new Error('The letter is too long.');
  await archiveLetter(fs, letter, now, 4);
}

export function letterPreviewDate(now: Date = new Date()): string {
  return appDayOf(now, 4);
}
