/**
 * Motion tokens — design.md 8.2 (Material 3 Expressive spring tokens).
 *
 * Reanimated's withSpring takes a damping coefficient, not a ratio.
 * damping = 2 * ratio * sqrt(stiffness) (mass 1). The helper below is the
 * only place spring values are computed; design tokens are never hardcoded
 * in components.
 */

export interface SpringToken {
  stiffness: number;
  dampingRatio: number;
  /** Precomputed for Reanimated; mass is always 1. */
  damping: number;
  mass: 1;
}

export function spring(stiffness: number, dampingRatio: number): SpringToken {
  return {
    stiffness,
    dampingRatio,
    damping: 2 * dampingRatio * Math.sqrt(stiffness),
    mass: 1,
  };
}

export const springs = {
  spatialFast: spring(800, 0.6), // presses, chips, toggles, icon pops — 34
  spatialDefault: spring(380, 0.8), // most movement: sheets, cards, the Core — 31
  spatialSlow: spring(200, 0.8), // hero moments: full-screen, Gate reveal — 22.6
  spatialCalm: spring(700, 0.9), // non-bouncy movement, lists — 47.6
  effectsFast: spring(3800, 1.0), // small fades — 123
  effectsDefault: spring(1600, 1.0), // most fades — 80
  effectsSlow: spring(800, 1.0), // slow fades, glow — 56.6
} as const;

export type SpringTokenName = keyof typeof springs;

/** Strip a token down to what reanimated's withSpring accepts. */
export function springConfig(token: SpringToken): { stiffness: number; damping: number; mass: number } {
  return { stiffness: token.stiffness, damping: token.damping, mass: token.mass };
}

/** Choreography timings — design.md 8.3/8.5. Totals stay under the 2.5s cap. */
export const motionTiming = {
  entranceRise: 16, // px elements rise while fading in
  staggerMs: 50, // between staggered items (40-60)
  maxStaggerItems: 6,
  maxStaggerTotalMs: 600,
  exitRatio: 0.7, // exits are ~70% of entrance duration
  anticipationMaxMs: 1200,
  momentInteractiveMs: 2500, // hard cap before the user can act
  reducedMotionFadeMs: 200,
} as const;
