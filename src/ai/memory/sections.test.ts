import { createInMemoryFs, type MemoryFs } from './fs';
import { seedCoreMemory } from './seed';
import {
  appendToSection,
  readMemory,
  replaceSection,
  writeFile,
  ReadOnlyPathError,
  MissingHeaderError,
  SectionNotFoundError,
} from './sections';
import { BudgetExceededError, estimateTokens, budgetFor } from './budgets';

const fresh = async (): Promise<MemoryFs> => {
  const fs = createInMemoryFs();
  await seedCoreMemory(fs);
  return fs;
};

describe('readMemory', () => {
  it('reads a whole file and a single section', async () => {
    const fs = await fresh();
    await fs.write(
      'user/patterns.md',
      '<!-- description: observed patterns -->\n# Patterns\n\n## Mornings\nalso morning\n\n## Evenings\nlate nights\n',
    );
    const whole = await readMemory(fs, 'user/patterns.md');
    expect(whole.content).toContain('Mornings');
    const section = await readMemory(fs, 'user/patterns.md', 'Evenings');
    expect(section.content).toContain('late nights');
    expect(section.content).not.toContain('also morning');
    expect(section.content).toContain('## Evenings');
  });

  it('throws for a missing section', async () => {
    const fs = await fresh();
    await expect(readMemory(fs, 'core/rules.md', 'Nope')).rejects.toThrow(SectionNotFoundError);
  });
});

describe('write protection', () => {
  it('rejects writes into core/', async () => {
    const fs = await fresh();
    await expect(
      writeFile(fs, 'core/identity.md', '<!-- description: x -->\nhijacked', { compaction: true }),
    ).rejects.toThrow(ReadOnlyPathError);
    await expect(replaceSection(fs, 'core/rules.md', 'Safety floor', 'nothing')).rejects.toThrow(
      ReadOnlyPathError,
    );
  });

  it('rejects writes to MAP.md', async () => {
    const fs = await fresh();
    await expect(writeFile(fs, 'MAP.md', '<!-- description: x -->\nx', { compaction: true })).rejects.toThrow(
      ReadOnlyPathError,
    );
  });

  it('rejects traversal outside the memory root and non-writable roots', async () => {
    const fs = await fresh();
    await expect(writeFile(fs, '../evil.md', '<!-- description: x -->\nx')).rejects.toThrow();
    await expect(writeFile(fs, 'elsewhere/file.md', '<!-- description: x -->\nx')).rejects.toThrow(
      ReadOnlyPathError,
    );
  });

  it('requires a description header on write', async () => {
    const fs = await fresh();
    await expect(writeFile(fs, 'user/new.md', 'no header')).rejects.toThrow(MissingHeaderError);
  });
});

describe('section patching', () => {
  it('replace_section only touches the targeted section', async () => {
    const fs = await fresh();
    await fs.write(
      'user/patterns.md',
      '<!-- description: observed patterns -->\n# Patterns\n\n## Mornings\nold morning\n\n## Evenings\nkeep me\n',
    );
    await replaceSection(fs, 'user/patterns.md', 'Mornings', 'new morning\nmore morning');
    const content = await fs.read('user/patterns.md');
    expect(content).toContain('new morning\nmore morning');
    expect(content).toContain('## Evenings\nkeep me');
    expect(content).not.toContain('old morning');
    expect(content.startsWith('<!-- description: observed patterns -->')).toBe(true);
  });

  it('append_section appends inside the section, not at EOF', async () => {
    const fs = await fresh();
    await fs.write(
      'user/patterns.md',
      '<!-- description: observed patterns -->\n## Mornings\nline one\n\n## Evenings\nevening line\n',
    );
    await appendToSection(fs, 'user/patterns.md', 'Mornings', 'line two');
    const content = await fs.read('user/patterns.md');
    const mornings = content.indexOf('## Mornings');
    const evenings = content.indexOf('## Evenings');
    const line2 = content.indexOf('line two');
    expect(mornings).toBeGreaterThanOrEqual(0);
    expect(line2).toBeGreaterThan(mornings);
    expect(line2).toBeLessThan(evenings);
    expect(content).toContain('evening line');
  });

  it('append_section creates a missing section at the end', async () => {
    const fs = await fresh();
    await fs.write('user/patterns.md', '<!-- description: observed patterns -->\n## Mornings\nx\n');
    await appendToSection(fs, 'user/patterns.md', 'Afternoons', 'sun patches');
    const content = await fs.read('user/patterns.md');
    expect(content).toContain('## Afternoons\nsun patches');
  });
});

describe('budgets', () => {
  it('rejects writes over budget with a compact-first error', async () => {
    const fs = await fresh();
    const budget = budgetFor('user/goals.md')!;
    const big = '<!-- description: goals -->\n' + 'x'.repeat(budget * 4 + 4);
    await expect(writeFile(fs, 'user/goals.md', big)).rejects.toThrow(BudgetExceededError);
    await expect(writeFile(fs, 'user/goals.md', big)).rejects.toThrow(/compact/i);
  });

  it('estimateTokens approximates chars/4', () => {
    expect(estimateTokens('abcd')).toBe(1);
    expect(estimateTokens('abcde')).toBe(2);
  });

  it('MAP.md is regenerated on write', async () => {
    const fs = await fresh();
    await writeFile(fs, 'user/goals.md', '<!-- description: my goals -->\nrun far\n');
    const map = await fs.read('MAP.md');
    expect(map).toContain('user/goals.md — my goals');
  });
});
