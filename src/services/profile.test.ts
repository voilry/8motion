import { createInMemoryFs } from '../ai/memory/fs';
import { readGoals, readLetter, writeGoals, writeLetter } from './profile';

describe('profile memory service', () => {
  it('normalizes and persists at most two goals', async () => {
    const fs = createInMemoryFs();
    await writeGoals(fs, ['  Run a 5k  ', '', 'Write every morning', 'Third is dropped']);
    expect(await readGoals(fs)).toEqual(['Run a 5k', 'Write every morning']);
    expect(await fs.read('user/goals.md')).toContain('- Run a 5k');
  });

  it('saves the letter verbatim and archives a dated copy', async () => {
    const fs = createInMemoryFs();
    const letter = 'Dear future me,\n\nI am writing this because I miss the work.';
    await writeLetter(fs, letter, new Date(2026, 11, 15, 12));
    expect(await readLetter(fs)).toBe(letter);
    const archives = await fs.listRecursive('user/letters');
    expect(archives).toHaveLength(1);
    expect(await fs.read(archives[0]!)).toBe(letter);
  });
});
