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

describe('reset rollback on failure', () => {
  it('restores deleted memory files when removing a later file fails', async () => {
    const fs = createInMemoryFs();
    await fs.write('user/letter.md', 'keep me');
    await fs.write('world/stats.md', 'stats');
    await fs.write('scratch/notes.md', 'notes');

    let removed = 0;
    const failingFs = {
      ...fs,
      async remove(path: string) {
        removed += 1;
        if (removed === 2) throw new Error('storage read-only');
        await fs.remove(path);
      },
    };

    await expect(resetProgress(freshTestDb(), failingFs)).rejects.toMatchObject({
      name: 'ResetProgressError',
      stage: 'memory',
      rollbackComplete: true,
    });
    expect(await fs.read('user/letter.md')).toBe('keep me');
    expect(await fs.read('world/stats.md')).toBe('stats');
    expect(await fs.read('scratch/notes.md')).toBe('notes');
  });

  it('restores memory files when the database transaction fails', async () => {
    const fs = createInMemoryFs();
    await fs.write('user/letter.md', 'keep me');
    const execCalls: string[] = [];
    const failingDb = {
      all: () => [{ name: 'plans' }, { name: 'settings' }],
      exec: (sql: string) => {
        execCalls.push(sql);
      },
      run: () => {
        throw new Error('disk full');
      },
      first: () => undefined,
      close: () => undefined,
    };

    await expect(resetProgress(failingDb as never, fs)).rejects.toMatchObject({
      name: 'ResetProgressError',
      stage: 'database',
      rollbackComplete: true,
    });
    expect(await fs.read('user/letter.md')).toBe('keep me');
    expect(execCalls).toContain('BEGIN');
    expect(execCalls).toContain('ROLLBACK');
  });

  it('reports an incomplete rollback when memory cannot be restored', async () => {
    const fs = createInMemoryFs();
    await fs.write('user/letter.md', 'keep me');
    const failingFs = {
      ...fs,
      async remove() {
        throw new Error('remove failed');
      },
      async write() {
        throw new Error('write failed');
      },
    };

    await expect(resetProgress(freshTestDb(), failingFs)).rejects.toMatchObject({
      name: 'ResetProgressError',
      stage: 'memory',
      rollbackComplete: false,
    });
  });

  it('leaves data untouched when the memory snapshot cannot be read', async () => {
    const db = freshTestDb();
    new PlansRepo(db).insertCompiled(plan, compiled);
    const fs = createInMemoryFs();
    await fs.write('user/letter.md', 'keep me');
    const unreadableFs = {
      ...fs,
      async read() {
        throw new Error('unreadable');
      },
    };

    await expect(resetProgress(db, unreadableFs)).rejects.toMatchObject({
      stage: 'memory',
      rollbackComplete: true,
    });
    expect(new PlansRepo(db).latest()).toBeDefined();
    expect(await fs.exists('user/letter.md')).toBe(true);
  });
});
