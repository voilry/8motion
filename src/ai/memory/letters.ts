/**
 * Verbatim letter storage.
 *
 * The letter is the one user-authored document we never paraphrase. The
 * current copy lives at user/letter.md; each distinct version is archived by
 * content hash so retries do not multiply files and edits never erase the
 * original.
 */
import type { MemoryFs } from './fs';
import { sha256Hex } from './sha256';
import { appDayOf } from '../../engine/clock';

export interface ArchivedLetter {
  currentPath: string;
  archivePath: string;
}

export async function archiveLetter(
  fs: MemoryFs,
  letter: string,
  now: Date = new Date(),
  boundaryHour = 4,
): Promise<ArchivedLetter> {
  if (letter.length === 0) throw new Error('Cannot archive an empty letter.');
  const day = appDayOf(now, boundaryHour);
  const hash = sha256Hex(letter).slice(0, 16);
  const currentPath = 'user/letter.md';
  const archivePath = `user/letters/${day}-${hash}.md`;

  await fs.write(currentPath, letter);
  if (!(await fs.exists(archivePath))) {
    await fs.write(archivePath, letter);
  }
  return { currentPath, archivePath };
}
