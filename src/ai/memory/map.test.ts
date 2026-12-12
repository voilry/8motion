import { createInMemoryFs } from './fs';
import { seedCoreMemory } from './seed';
import {
  collectEntries,
  formatStamp,
  MissingDescriptionError,
  parseDescription,
  regenerateMap,
} from './map';

const withMemory = async () => {
  const fs = createInMemoryFs();
  await seedCoreMemory(fs);
  return fs;
};

describe('parseDescription', () => {
  it('reads the header on line 1 only', () => {
    expect(parseDescription('<!-- description: hello world -->\n# Body')).toBe('hello world');
    expect(parseDescription('# Title\n<!-- description: too late -->')).toBeNull();
    expect(parseDescription('no header')).toBeNull();
  });
});

describe('regenerateMap', () => {
  it('lists every seeded core file with its description', async () => {
    const fs = await withMemory();
    const content = await regenerateMap(fs);
    expect(content).toContain('core/identity.md — ');
    expect(content).toContain('core/rules.md — ');
    expect(content).toContain('core/personas/sarcastic.md — ');
    expect(content).toContain('(updated ');
    // MAP.md itself is never listed as an entry
    expect(content).not.toMatch(/- MAP\.md /);
    // And the map carries its own description header
    expect(parseDescription(content)).toBeTruthy();
  });

  it('gives an accurate map after user files appear', async () => {
    const fs = await withMemory();
    await fs.write('user/patterns.md', '<!-- description: recurring patterns I have noticed -->\nnoon slump\n');
    await fs.write('ops/decisions.log', '<!-- description: why I did what I did -->\n2026-12-13 kept streak\n');
    const content = await regenerateMap(fs);
    expect(content).toContain('user/patterns.md — recurring patterns I have noticed');
    expect(content).toContain('ops/decisions.log — why I did what I did');
  });

  it('rejects a file without a description header', async () => {
    const fs = await withMemory();
    await fs.write('user/notes.md', 'no header here');
    await expect(regenerateMap(fs)).rejects.toThrow(MissingDescriptionError);
    await expect(collectEntries(fs)).rejects.toThrow(/user\/notes\.md/);
  });

  it('is stable across runs when nothing changed', async () => {
    const fs = await withMemory();
    const first = await regenerateMap(fs);
    const second = await regenerateMap(fs);
    expect(second).toBe(first);
  });

  it('reflects edits to descriptions', async () => {
    const fs = await withMemory();
    await fs.write('user/patterns.md', '<!-- description: first -->\nx\n');
    const before = await regenerateMap(fs);
    expect(before).toContain('user/patterns.md — first');
    // ensure mtime moves forward
    await new Promise((r) => setTimeout(r, 5));
    await fs.write('user/patterns.md', '<!-- description: second -->\nx\n');
    const after = await regenerateMap(fs);
    expect(after).toContain('user/patterns.md — second');
    expect(after).not.toContain('user/patterns.md — first');
  });
});

describe('formatStamp', () => {
  it('formats local time as YYYY-MM-DD HH:mm', () => {
    expect(formatStamp(new Date(2026, 11, 13, 9, 5).getTime())).toBe('2026-12-13 09:05');
  });
});
