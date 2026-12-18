import { cosineSimilarity, normalizeForSimilarity, tokenize } from '../engine/text/similarity';
import { LEXICAL_MODEL_VERSION, MODEL_DIMENSIONS } from './model';
import { l2Normalize } from './vector';
import type { TextEmbedder } from './types';

/** Stable FNV-1a, used only for the rebuildable lexical fallback index. */
function featureHash(term: string): { index: number; sign: number } {
  let hash = 0x811c9dc5;
  for (let i = 0; i < term.length; i++) {
    hash ^= term.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  const unsigned = hash >>> 0;
  return { index: unsigned % MODEL_DIMENSIONS, sign: (unsigned & 0x40000000) === 0 ? 1 : -1 };
}

export function lexicalVector(text: string): Float32Array {
  const terms = tokenize(normalizeForSimilarity(text));
  const vector = new Float32Array(MODEL_DIMENSIONS);
  for (let i = 0; i < terms.length; i++) {
    const unigram = featureHash(`u:${terms[i]}`);
    vector[unigram.index]! += unigram.sign;
    if (i + 1 < terms.length) {
      const bigram = featureHash(`b:${terms[i]}:${terms[i + 1]}`);
      vector[bigram.index]! += bigram.sign * 0.75;
    }
  }
  try {
    return l2Normalize(vector);
  } catch {
    // Empty text has no lexical meaning. It is never searchable above zero.
    return vector;
  }
}

export function lexicalCompare(a: string, b: string): number {
  return cosineSimilarity(normalizeForSimilarity(a), normalizeForSimilarity(b));
}

export const lexicalEmbedder: TextEmbedder = {
  modelVersion: LEXICAL_MODEL_VERSION,
  async embed(text: string) {
    return lexicalVector(text);
  },
};
