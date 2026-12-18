import { freshTestDb } from '../data/testUtils';
import { lexicalVector } from './lexical';
import { LEXICAL_MODEL_VERSION } from './model';
import { createIntelligence } from './service';
import type { IndexSource, TextEmbedder } from './types';

const NOW = new Date(2026, 11, 18, 12).getTime();

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function fakeModel(version = 'fixture-model-v1'): TextEmbedder {
  return {
    modelVersion: version,
    embed: async (text) => lexicalVector(text),
  };
}

describe('OnDeviceIntelligence', () => {
  it('stores Float32 BLOBs with model_version and searches without duplicates', async () => {
    const db = freshTestDb();
    const intelligence = createIntelligence({
      db,
      loadEmbedder: async () => fakeModel(),
      now: () => NOW,
    });

    await intelligence.indexText('note', 'user/patterns.md', 'Morning runs help me focus');
    await intelligence.indexText('note', 'user/patterns.md', 'Morning runs help me focus');
    await intelligence.indexText('note', 'user/goals.md', 'Finish the quarterly budget report');

    const hits = await intelligence.search('running in the morning helps concentration', 2, {
      sourceTypes: ['note'],
    });
    const rows = db.all<{ model_version: string; vector: Uint8Array }>(
      'SELECT model_version, vector FROM embeddings',
    );
    expect(rows).toHaveLength(2);
    expect(rows[0]?.model_version).toBe('fixture-model-v1');
    expect(rows[0]?.vector.byteLength).toBe(384 * 4);
    expect(hits[0]?.sourceId).toBe('user/patterns.md');
    expect(hits[0]?.modelVersion).toBe('fixture-model-v1');
  });

  it('reuses normalized vectors for repeated text and compaction comparisons', async () => {
    const db = freshTestDb();
    const embed = jest.fn(async (text: string) => lexicalVector(text));
    const intelligence = createIntelligence({
      db,
      loadEmbedder: async () => ({ modelVersion: 'cached-model', embed }),
    });
    await intelligence.embed('repeated representative');
    await intelligence.embed('repeated representative');
    await intelligence.compare('repeated representative', 'another observation');
    await intelligence.compare('repeated representative', 'another observation');
    expect(embed).toHaveBeenCalledTimes(2);
  });

  it('limits recent similarity by source kind and source timestamp', async () => {
    const db = freshTestDb();
    const intelligence = createIntelligence({
      db,
      loadEmbedder: async () => fakeModel(),
      now: () => NOW,
    });
    const text = 'Walk twenty minutes before breakfast';
    await intelligence.indexText('quest', 'old', text, NOW - 20 * 86400000);
    await intelligence.indexText('quest', 'recent', text, NOW - 2 * 86400000);
    await intelligence.indexText('note', 'recent-note', text, NOW - 86400000);
    await intelligence.indexText('quest', 'future', text, NOW + 86400000);

    expect(await intelligence.similarityToRecent(text, 'quest', 14, NOW)).toBeGreaterThan(0.99);
    await db.run("DELETE FROM embeddings WHERE source_id = 'recent'");
    expect(await intelligence.similarityToRecent(text, 'quest', 14, NOW)).toBe(0);
  });

  it('works with the model disabled and never invokes its loader', async () => {
    const db = freshTestDb();
    const loadEmbedder = jest.fn(async () => fakeModel());
    const intelligence = createIntelligence({
      db,
      loadEmbedder,
      enabled: () => false,
      now: () => NOW,
    });

    const item = await intelligence.indexText('debrief', '2026-12-18', 'ran 3k, knee felt off');
    expect(item.modelVersion).toBe(LEXICAL_MODEL_VERSION);
    expect(await intelligence.tag('ran 3k, knee felt off')).toEqual(
      expect.arrayContaining(['injury', 'fatigue']),
    );
    expect(loadEmbedder).not.toHaveBeenCalled();
    expect(
      await intelligence.compare('Walk before breakfast', 'Walk before breakfast'),
    ).toBeCloseTo(1, 12);
  });

  it('falls back when model loading fails', async () => {
    const db = freshTestDb();
    const errors: unknown[] = [];
    const intelligence = createIntelligence({
      db,
      loadEmbedder: async () => {
        throw new Error('ORT unavailable');
      },
      onError: (error) => errors.push(error),
    });
    const item = await intelligence.indexText(
      'note',
      'scratch/note.md',
      'knee felt off after a run',
    );
    expect(item.modelVersion).toBe(LEXICAL_MODEL_VERSION);
    expect(errors).toHaveLength(1);
    expect((await intelligence.search('knee felt off', 1))[0]?.sourceId).toBe('scratch/note.md');
  });

  it('revalidates a slow native result after a concurrent failure switches to lexical', async () => {
    const db = freshTestDb();
    const slow = deferred<Float32Array>();
    const started = deferred<void>();
    const intelligence = createIntelligence({
      db,
      loadEmbedder: async () => ({
        modelVersion: 'racy-model',
        embed: async (text) => {
          if (text === 'slow note') {
            started.resolve();
            return slow.promise;
          }
          if (text === 'failing note') throw new Error('native inference failed');
          return lexicalVector(text);
        },
      }),
    });

    const slowWrite = intelligence.indexText('note', 'slow', 'slow note');
    await started.promise;
    await intelligence.indexText('note', 'failed', 'failing note');
    slow.resolve(lexicalVector('slow note'));
    await slowWrite;

    const rows = db.all<{ model_version: string }>('SELECT model_version FROM embeddings');
    expect(rows).toHaveLength(2);
    expect(rows.every((row) => row.model_version === LEXICAL_MODEL_VERSION)).toBe(true);
    expect(
      db.first<{ value: string }>("SELECT value FROM meta WHERE key = 'intelligence_model_version'")
        ?.value,
    ).toBe(LEXICAL_MODEL_VERSION);
    expect(
      (await intelligence.search('slow note', 5, { minScore: -1 })).every(
        (hit) => hit.modelVersion === LEXICAL_MODEL_VERSION,
      ),
    ).toBe(true);
  });

  it('atomically rebuilds all sources when the model version changes', async () => {
    const db = freshTestDb();
    const sources: IndexSource[] = [
      { sourceType: 'note', sourceId: 'a', text: 'A knee pain observation', createdAt: 10 },
      { sourceType: 'note', sourceId: 'b', text: 'A sleep observation', createdAt: 20 },
    ];
    const first = createIntelligence({
      db,
      loadEmbedder: async () => fakeModel('model-v1'),
      sources: async () => sources,
    });
    await first.reindexAll();
    expect(db.all('SELECT * FROM embeddings')).toHaveLength(2);

    const second = createIntelligence({
      db,
      loadEmbedder: async () => fakeModel('model-v2'),
      sources: async () => sources,
    });
    expect((await second.search('knee pain', 1))[0]?.modelVersion).toBe('model-v2');
    expect(db.all('SELECT * FROM embeddings')).toHaveLength(2);
    expect(
      db.first<{ value: string }>("SELECT value FROM meta WHERE key = 'intelligence_model_version'")
        ?.value,
    ).toBe('model-v2');

    sources.pop();
    const maintenance = await second.reindexAll();
    expect(maintenance).toEqual({ modelVersion: 'model-v2', indexed: 1, removed: 1 });
    expect(db.all('SELECT * FROM embeddings')).toHaveLength(1);
  });

  it('rebuilds in lexical space if inference fails during a model rebuild', async () => {
    const db = freshTestDb();
    const sources: IndexSource[] = [{ sourceType: 'note', sourceId: 'a', text: 'knee felt off' }];
    const intelligence = createIntelligence({
      db,
      loadEmbedder: async () => ({
        modelVersion: 'broken-model',
        embed: async () => {
          throw new Error('inference failed');
        },
      }),
      sources: async () => sources,
    });
    const result = await intelligence.reindexAll();
    expect(result.modelVersion).toBe(LEXICAL_MODEL_VERSION);
    expect(result.indexed).toBe(1);
    expect(
      db.first<{ model_version: string }>('SELECT model_version FROM embeddings')?.model_version,
    ).toBe(LEXICAL_MODEL_VERSION);
  });
});
