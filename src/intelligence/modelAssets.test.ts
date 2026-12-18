import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { MODEL_MANIFEST, MODEL_DIMENSIONS, MODEL_MAX_TOKENS } from './model';

describe('bundled model manifest', () => {
  it.each(['model', 'vocab'] as const)('pins the real %s bytes and SHA-256', (kind) => {
    const spec = MODEL_MANIFEST.files[kind];
    const bytes = readFileSync(`assets/models/${spec.name}`);
    expect(statSync(`assets/models/${spec.name}`).size).toBe(spec.bytes);
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(spec.sha256);
  });

  it('bundles the complete BERT vocabulary within the model budget', () => {
    const vocab = readFileSync('assets/models/vocab.txt', 'utf8').split('\n');
    expect(vocab).toHaveLength(30_523); // trailing newline after 30,522 tokens
    expect(vocab[100]).toBe('[UNK]');
    expect(vocab[101]).toBe('[CLS]');
    expect(vocab[102]).toBe('[SEP]');
    expect(MODEL_DIMENSIONS).toBe(384);
    expect(MODEL_MAX_TOKENS).toBe(128);
    expect(MODEL_MANIFEST.files.model.bytes).toBeLessThan(25 * 1024 * 1024);
  });
});
