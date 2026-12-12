import { createInMemoryFs, type MemoryFs } from './fs';
import { seedCoreMemory } from './seed';
import {
  createMemoryToolContext,
  read_file,
  write_patch,
  search_memory,
  log_decision,
  ReadBeforeWriteError,
  type MemoryToolContext,
} from './tools';
import { ReadOnlyPathError } from './sections';

const fresh = async (): Promise<{ fs: MemoryFs; ctx: MemoryToolContext }> => {
  const fs = createInMemoryFs();
  await seedCoreMemory(fs);
  const ctx = createMemoryToolContext(fs, 'run-test');
  return { fs, ctx };
};

describe('read_file', () => {
  it('reads whole files and sections, and records the read', async () => {
    const { ctx } = await fresh();
    await read_file(ctx, 'core/rules.md', 'Safety floor (non-negotiable, code-enforced)');
    expect(ctx.readLog.has('core/rules.md')).toBe(true);
  });

  it('allows core reads (read-only ≠ unreadable)', async () => {
    const { ctx } = await fresh();
    const out = await read_file(ctx, 'core/identity.md');
    expect(out.content).toContain('You are the System');
  });
});

describe('write_patch', () => {
  it('forbids core/ writes at the tool layer', async () => {
    const { ctx } = await fresh();
    await read_file(ctx, 'core/rules.md');
    await expect(
      write_patch(ctx, 'core/rules.md', { kind: 'append_section', heading: 'Safety floor', body: 'lol' }),
    ).rejects.toThrow(ReadOnlyPathError);
    await expect(write_patch(ctx, 'core/new.md', { kind: 'create_file', content: '<!-- description: x -->\ny' })).rejects.toThrow(
      ReadOnlyPathError,
    );
  });

  it('requires world/stats.md to be read before non-bootstrap world writes', async () => {
    const { ctx } = await fresh();
    await expect(
      write_patch(ctx, 'world/codex.md', { kind: 'create_file', content: '<!-- description: codex -->\n' }),
    ).rejects.toThrow(ReadBeforeWriteError);
  });

  it('bootstraps the very first world/stats.md without a prior read', async () => {
    const { ctx } = await fresh();
    await write_patch(ctx, 'world/stats.md', { kind: 'create_file', content: '<!-- description: stats the AI created -->\n' });
    const after = await ctx.fs.read('world/stats.md');
    expect(after).toContain('stats');
  });

  it('blocks other world writes until world/stats.md is read', async () => {
    const { ctx } = await fresh();
    await write_patch(ctx, 'world/stats.md', { kind: 'create_file', content: '<!-- description: stats -->\n' });
    await expect(
      write_patch(ctx, 'world/lore.md', { kind: 'create_file', content: '<!-- description: lore -->\n' }),
    ).rejects.toThrow(ReadBeforeWriteError);
    await read_file(ctx, 'world/stats.md');
    await write_patch(ctx, 'world/lore.md', { kind: 'create_file', content: '<!-- description: lore -->\n' });
    expect(await ctx.fs.exists('world/lore.md')).toBe(true);
  });

  it('requires reading an existing non-scratch file before patching it', async () => {
    const { ctx } = await fresh();
    await ctx.fs.write('user/goals.md', '<!-- description: goals -->\n## Current\nrun a 5k\n');
    await expect(
      write_patch(ctx, 'user/goals.md', { kind: 'append_section', heading: 'Current', body: 'lift twice a week' }),
    ).rejects.toThrow(ReadBeforeWriteError);
    await read_file(ctx, 'user/goals.md');
    await write_patch(ctx, 'user/goals.md', { kind: 'append_section', heading: 'Current', body: 'lift twice a week' });
    expect(await ctx.fs.read('user/goals.md')).toContain('lift twice a week');
  });

  it('scratch/ can be written without a prior read', async () => {
    const { ctx } = await fresh();
    await ctx.fs.write('scratch/notes_to_self.md', '<!-- description: handoff notes -->\n- previous note\n');
    await write_patch(ctx, 'scratch/notes_to_self.md', {
      kind: 'append_section',
      heading: 'Handoff',
      body: 'picked up at the pool drill',
    });
    expect(await ctx.fs.read('scratch/notes_to_self.md')).toContain('pool drill');
  });
});

describe('search_memory', () => {
  it('finds relevant files with term frequency and phrase bonus', async () => {
    const { ctx } = await fresh();
    await ctx.fs.write('user/patterns.md', '<!-- description: patterns -->\nmorning energy is high before 8am; mornings\n');
    await ctx.fs.write('user/goals.md', '<!-- description: goals -->\nrun far\n');
    const hits = await search_memory(ctx, 'morning');
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0]!.path).toBe('user/patterns.md');
  });

  it('returns nothing for no-match queries', async () => {
    const { ctx } = await fresh();
    expect(await search_memory(ctx, 'zzzqqqxyzzy')).toEqual([]);
  });
});

describe('log_decision', () => {
  it('appends rolling entries and trims to 30', async () => {
    const { ctx } = await fresh();
    for (let i = 0; i < 35; i++) {
      await log_decision(ctx, `decision number ${i} about the plan`);
    }
    const content = await ctx.fs.read('ops/decisions.log');
    const lines = content.split('\n').filter((l) => l.trim() && !l.startsWith('<!--'));
    expect(lines.length).toBe(30);
    expect(lines[lines.length - 1]).toContain('decision number 34');
    expect(lines[0]).toContain('decision number 5');
  });

  it('rejects junk entries', async () => {
    const { ctx } = await fresh();
    await expect(log_decision(ctx, 'ok')).rejects.toThrow(/at least/);
  });
});
