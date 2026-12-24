import type { ExportedData } from './dataPortability';
import {
  ExportFileError,
  serializeExport,
  writeAndShareExport,
  type ExportFileIo,
} from './exportFile';

const sample: ExportedData = {
  format: '8motion-export',
  version: 1,
  exportedAt: '2026-12-22T09:00:00.000Z',
  tables: { plans: [{ date: '2026-12-22' }] },
  memory: { 'user/letter.md': 'Dear future me.' },
};

function io(overrides: Partial<ExportFileIo> = {}): ExportFileIo {
  return {
    availableBytes: () => 1024 * 1024,
    write: jest.fn(async (_name, contents) => {
      return `file:///cache/${JSON.stringify(contents.length)}`;
    }),
    share: jest.fn(async () => true),
    ...overrides,
  };
}

describe('export file serialization', () => {
  it('serializes the complete backup shape', () => {
    const text = serializeExport(sample);
    const parsed = JSON.parse(text) as ExportedData;
    expect(parsed.format).toBe('8motion-export');
    expect(parsed.version).toBe(1);
    expect(parsed.tables.plans).toEqual([{ date: '2026-12-22' }]);
    expect(parsed.memory['user/letter.md']).toBe('Dear future me.');
  });

  it.each([
    null,
    undefined,
    { ...sample, format: 'other' },
    { ...sample, version: 2 },
    { ...sample, tables: null },
    { ...sample, memory: null },
    { ...sample, tables: [] },
  ])('rejects malformed export shapes (%p)', (bad) => {
    expect(() => serializeExport(bad as unknown as ExportedData)).toThrow(ExportFileError);
  });
});

describe('writeAndShareExport', () => {
  it('writes the file and reports sharing', async () => {
    const adapter = io();
    const outcome = await writeAndShareExport('{}', 'export.json', adapter);
    expect(outcome).toEqual({
      filename: 'export.json',
      uri: expect.stringContaining('file://'),
      shared: true,
    });
    expect(adapter.write).toHaveBeenCalledWith('export.json', '{}');
    expect(adapter.share).toHaveBeenCalledWith(outcome.uri, 'export.json');
  });

  it('keeps the saved file when sharing is unavailable', async () => {
    const adapter = io({ share: async () => false });
    const outcome = await writeAndShareExport('{}', 'export.json', adapter);
    expect(outcome.shared).toBe(false);
    expect(outcome.filename).toBe('export.json');
  });

  it('keeps the saved file when the share sheet throws', async () => {
    const adapter = io({
      share: async () => {
        throw new Error('activity unavailable');
      },
    });
    const outcome = await writeAndShareExport('{}', 'export.json', adapter);
    expect(outcome.shared).toBe(false);
  });

  it('refuses to write with too little free space', async () => {
    const adapter = io({ availableBytes: () => 128 });
    await expect(writeAndShareExport('x'.repeat(512), 'export.json', adapter)).rejects.toMatchObject({
      reason: 'storage',
    });
    expect(adapter.write).not.toHaveBeenCalled();
  });

  it('maps out-of-space write failures to a storage error', async () => {
    const adapter = io({
      write: async () => {
        throw new Error('ENOSPC: no space left on device');
      },
    });
    await expect(writeAndShareExport('{}', 'export.json', adapter)).rejects.toMatchObject({
      reason: 'storage',
    });
    expect(adapter.share).not.toHaveBeenCalled();
  });

  it('maps other write failures to a write error', async () => {
    const adapter = io({
      write: async () => {
        throw new Error('EACCES');
      },
    });
    await expect(writeAndShareExport('{}', 'export.json', adapter)).rejects.toMatchObject({
      reason: 'write',
    });
    expect(adapter.share).not.toHaveBeenCalled();
  });

  it('still writes when available space is unknown', async () => {
    const adapter = io({ availableBytes: undefined });
    const outcome = await writeAndShareExport('{}', 'export.json', adapter);
    expect(outcome.shared).toBe(true);
  });
});
