/**
 * Liquid fill math for the quest-running Core state (design.md 10, 13.8).
 * Pure functions, unit-tested; the Skia layer only consumes the output.
 */

export interface WaveSpec {
  /** Radius of the containing circle (form is centered at 0,0). */
  radius: number;
  /** 0..1 — how much of the Core is filled (1 = full). */
  fill: number;
  /** Wave phase in radians (advance over time for drift). */
  phase: number;
  /** Wave amplitude in radius units. */
  amplitude?: number;
}

/** Width of the visible flat liquid line at a given height offset from center. */
function halfWidthAt(y: number, r: number): number {
  'worklet';
  const inner = r * r - y * y;
  return inner <= 0 ? 0 : Math.sqrt(inner);
}

/**
 * Build the points of the liquid surface line at height `level` (0 = bottom, 1 = top
 * mapped onto the vertical span of the circle). The line follows a sine wave and
 * is clipped by the Core outline at render time, so we only need the wave itself.
 */
export function liquidSurface(spec: WaveSpec): { x: number; y: number }[] {
  'worklet';
  const { radius, fill, phase } = spec;
  const amplitude = spec.amplitude === undefined ? 0.035 : spec.amplitude;
  const clamped = Math.min(1, Math.max(0, fill));
  const y = radius - clamped * 2 * radius; // fill=1 -> top (−r), fill=0 -> bottom (+r)
  const amp = amplitude * radius * (0.6 + 0.4 * (1 - clamped)); // calmer near full
  const half = halfWidthAt(y, radius) * 1.15; // overshoot sides; clip handles the rest
  const segments = 24;
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const x = -half + t * half * 2;
    const wave = Math.sin(t * Math.PI * 2.2 + phase) * amp;
    pts.push({ x, y: y + wave });
  }
  return pts;
}

/**
 * Points of the full liquid body: the surface wave plus the bottom corners,
 * to be rendered as a filled path (clipped by the Core outline).
 */
export function liquidBody(spec: WaveSpec): { x: number; y: number }[] {
  'worklet';
  const surface = liquidSurface(spec);
  const bottom = spec.radius * 1.2;
  return [...surface, { x: surface[surface.length - 1].x, y: bottom }, { x: surface[0].x, y: bottom }];
}

export function clampFill(v: number): number {
  'worklet';
  return Math.min(1, Math.max(0, v));
}
