import { createInMemoryFs } from './fs';
import { seedCoreMemory } from './seed';
import { regenerateMap } from './map';
import { writeDayArchive, readDayArchive } from './archive';

const payload = {
  date: '2026-12-12',
  closedAt: 1765500000000,
  state: 'closed' as const,
  quests: [{ id: 'q1', result: 'completed' }],
  mood: 'steady',
};

describe('writeDayArchive', () => {
  it('writes a JSON archive readable by readDayArchive', async () => {
    const fs = createInMemoryFs();
    await seedCoreMemory(fs);
    const path = await writeDayArchive(fs, payload);
    expect(path).toBe('quests/archive/2026-12-12.json');
    const back = await readDayArchive(fs, '2026-12-12');
    expect(back?.state).toBe('closed');
    expect(back?.date).toBe('2026-12-12');
    expect((back as typeof payload).quests[0].result).toBe('completed');
  });

  it('rejects invalid dates and non-closed states', async () => {
    const fs = createInMemoryFs();
    await expect(writeDayArchive(fs, { ...payload, date: '12/12/2026' })).rejects.toThrow();
    await expect(
      writeDayArchive(fs, { ...payload, state: 'planned' as never }),
    ).rejects.toThrow();
  });

  it('archives appear in MAP.md with a description', async () => {
    const fs = createInMemoryFs();
    await seedCoreMemory(fs);
    await writeDayArchive(fs, payload);
    const map = await regenerateMap(fs);
    expect(map).toContain('quests/archive/2026-12-12.json — Raw digest of 2026-12-12');
  });

  it('overwrites idempotently for the same date', async () => {
    const fs = createInMemoryFs();
    await writeDayArchive(fs, payload);
    await writeDayArchive(fs, { ...payload, mood: 'tired' });
    const back = await readDayArchive<typeof payload>(fs, '2026-12-12');
    expect(back?.mood).toBe('tired');
  });
});
