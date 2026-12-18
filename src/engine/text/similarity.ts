/**
 * Tiny lexical similarity (cosine over term frequencies).
 * Permanent fallback when the on-device model is disabled or cannot load
 * (agent.md 13), and the synchronous validator's baseline.
 */

const STOPWORDS = new Set([
  'a',
  'an',
  'and',
  'are',
  'as',
  'at',
  'be',
  'but',
  'by',
  'for',
  'from',
  'has',
  'have',
  'he',
  'her',
  'his',
  'i',
  'in',
  'is',
  'it',
  'its',
  'of',
  'on',
  'or',
  'she',
  'that',
  'the',
  'their',
  'this',
  'to',
  'was',
  'will',
  'with',
  'you',
  'your',
]);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !STOPWORDS.has(t));
}

export function cosineSimilarity(a: string, b: string): number {
  const ta = tokenize(a);
  const tb = tokenize(b);
  if (ta.length === 0 || tb.length === 0) return 0;

  const freqA = new Map<string, number>();
  const freqB = new Map<string, number>();
  for (const t of ta) freqA.set(t, (freqA.get(t) ?? 0) + 1);
  for (const t of tb) freqB.set(t, (freqB.get(t) ?? 0) + 1);

  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (const [term, ca] of freqA) {
    normA += ca * ca;
    const cb = freqB.get(term);
    if (cb) dot += ca * cb;
  }
  for (const cb of freqB.values()) normB += cb * cb;
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

/** Strip URLs/emails before similarity so shared links don't fake similarity. */
export function normalizeForSimilarity(text: string): string {
  return text.replace(/https?:\/\/\S+/g, ' ').replace(/\S+@\S+\.\S+/g, ' ');
}
