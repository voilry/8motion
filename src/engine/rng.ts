/**
 * Deterministic RNG helpers. Engine code never uses Math.random(): every
 * stochastic decision flows from an explicit seed so compiles, plans and
 * tests are reproducible.
 */

/** 32-bit FNV-1a hash of a string. */
export function fnv1a(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32 — small fast seeded PRNG, returns values in [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Seeded RNG from a string seed. */
export function rngFromString(seed: string): () => number {
  return mulberry32(fnv1a(seed));
}

/** Deterministic short id derived from seed parts (not cryptographic). */
export function deterministicId(prefix: string, ...seedParts: string[]): string {
  const h = fnv1a(seedParts.join('::'));
  const rand = mulberry32(h);
  // Two more rounds for a wider stamp.
  const a = Math.floor(rand() * 0xffffffff).toString(16).padStart(8, '0');
  const b = Math.floor(rand() * 0xffffffff).toString(16).padStart(8, '0');
  return `${prefix}_${a}${b}`;
}

/** Pick an integer in [min, max] (inclusive) from a uniform source. */
export function rollInt(rng: () => number, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1));
}
