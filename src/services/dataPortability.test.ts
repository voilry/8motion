import { createInMemoryFs } from '../ai/memory/fs';
import { seedCoreMemory } from '../ai/memory/seed';
import { freshTestDb } from '../data/testUtils';
import { exportFilename, exportUserData, resetProgress } from './dataPortability';
import { PlansRepo } from '../data/repositories/plans';
import { SettingsRepo } from '../data/repositories/settings';
import { VALID_PLAN } from '../engine/plan/fixtures';
import { compilePlan } from '../engine/plan/compile';

const plan = { ...VALID_PLAN, forDates: ['2026-03-16'] };
const compiled = compilePlan(plan);

describe('data portability', () => {
  it('exports SQLite rows and memory files without any secure-store values', async () => {
    const db = freshTestDb();
    new PlansRepo(db).insertCompiled(plan, compiled);
    new SettingsRepo(db).set('ai_base_url', 'https://api.example.com/v1');
    const fs = createInMemoryFs();
    await seedCoreMemory(fs);
    await fs.write('user/letter.md', 'Dear future me, I am writing this.');

    const exported = await exportUserData(db, fs);
    const json = JSON.stringify(exported);

    expect(exported.format).toBe('8motion-export');
    expect(exported.tables.plans).toHaveLength(1);
    expect(exported.memory['user/letter.md']).toBe('Dear future me, I am writing this.');
    expect(json).toContain('ai_base_url');
    expect(json).not.toContain('eightmotion.ai_api_key');
    expect(exportFilename(new Date(2026, 11, 15, 9, 5))).toBe(
      '8motion-export-2026-12-15-0905.json',
    );
  });

  it('resets player data and user memory while preserving provider endpoint settings', async () => {
    const db = freshTestDb();
    new PlansRepo(db).insertCompiled(plan, compiled);
    const settings = new SettingsRepo(db);
    settings.set('ai_base_url', 'https://api.example.com/v1');
    settings.set('haptics', false);
    const fs = createInMemoryFs();
    await seedCoreMemory(fs);
    await fs.write('user/letter.md', 'private draft');
    await fs.write('world/stats.md', '<!-- description: stats -->\n# Stats\n');

    const result = await resetProgress(db, fs);

    expect(result.tablesReset).toBeGreaterThan(0);
    expect(result.memoryFilesDeleted).toBe(2);
    expect(new PlansRepo(db).latest()).toBeUndefined();
    expect(settings.get('ai_base_url')).toBe('https://api.example.com/v1');
    expect(settings.get('haptics')).toBeUndefined();
    expect(await fs.exists('user/letter.md')).toBe(false);
    expect(await fs.exists('world/stats.md')).toBe(false);
    expect(db.first<{ level: number }>('SELECT level FROM progress WHERE id = 1')).toEqual({
      level: 1,
    });
  });
});
