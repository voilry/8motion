/**
 * Core outline engine (design.md 10, 6.2).
 *
 * Every Core form is a closed outline resampled to a fixed number of points,
 * centroid-centered and RMS-normalized, so any two forms can be morphed by
 * lerping points 1:1. Forms are authored as parametric radial functions
 * r(theta) = 1 + harmonics; `arch` (the day-ready doorway) and the round
 * forms all go through the same resample path so morphs never twist.
 *
 * Pure math, no React Native / Skia imports.
 */

export const CORE_POINTS = 64;

export interface Point {
  x: number;
  y: number;
}

export type CoreFormId =
  | 'circle' // E
  | 'softBurst' // D
  | 'cookie' // C
  | 'clover' // B
  | 'flower' // A
  | 'bloom' // S
  | 'arch'; // day-ready / doorway (morph target, not a rank)

export type Rank = 'E' | 'D' | 'C' | 'B' | 'A' | 'S';

export const RANK_FORM: Record<Rank, CoreFormId> = {
  E: 'circle',
  D: 'softBurst',
  C: 'cookie',
  B: 'clover',
  A: 'flower',
  S: 'bloom',
};

const TAU = Math.PI * 2;

/** Harmonic profile: radius multiplier at angle theta for each form. */
const RADIAL_PROFILES: Partial<Record<CoreFormId, (theta: number) => number>> = {
  circle: () => 1,
  // A whisper of structure — barely not-a-circle.
  softBurst: (t) => 1 + 0.045 * Math.cos(6 * t) + 0.018 * Math.cos(2 * t),
  // Scalloped biscuit edge.
  cookie: (t) => 1 + 0.105 * Math.cos(8 * t),
  // Four-lobed clover.
  clover: (t) => 1 + 0.17 * Math.cos(4 * t),
  // Six soft petals.
  flower: (t) => 1 + 0.15 * Math.cos(6 * t) + 0.03 * Math.cos(12 * t),
  // Eight-lobed bloom, the richest form.
  bloom: (t) => 1 + 0.16 * Math.cos(8 * t) + 0.045 * Math.cos(4 * t),
};

function rawRadialPoints(form: CoreFormId, samples: number): Point[] {
  const profile = RADIAL_PROFILES[form];
  if (!profile) throw new Error(`No radial profile for form: ${form}`);
  const pts: Point[] = [];
  for (let i = 0; i < samples; i++) {
    const t = (i / samples) * TAU;
    const r = profile(t);
    pts.push({ x: Math.cos(t) * r, y: Math.sin(t) * r });
  }
  return pts;
}

/** Doorway outline: flat bottom, straight sides, semicircle top. */
function rawArchPoints(samples: number): Point[] {
  // Unit-ish bounding box; normalization happens later for all forms.
  const halfWidth = 0.62;
  const bottom = 0.78;
  const springY = -0.12; // where the arc starts
  const arcCy = springY;
  const arcR = halfWidth;

  // Walk the perimeter: bottom edge (right→left), left wall up, arc, right wall down.
  const raw: Point[] = [];
  const bottomSteps = 24;
  for (let i = 0; i <= bottomSteps; i++) {
    const x = halfWidth - (i / bottomSteps) * halfWidth * 2;
    raw.push({ x, y: bottom });
  }
  const wallSteps = 16;
  for (let i = 1; i <= wallSteps; i++) {
    const y = bottom - (i / wallSteps) * (bottom - springY);
    raw.push({ x: -halfWidth, y });
  }
  const arcSteps = 96;
  for (let i = 1; i <= arcSteps; i++) {
    const a = Math.PI - (i / arcSteps) * Math.PI; // π → 0 over the top
    raw.push({ x: Math.cos(a) * arcR, y: arcCy - Math.sin(a) * arcR });
  }
  for (let i = 1; i <= wallSteps; i++) {
    const y = springY + (i / wallSteps) * (bottom - springY);
    raw.push({ x: halfWidth, y });
  }
  return resampleClosed(raw, samples);
}

function centroid(pts: Point[]): Point {
  let sx = 0;
  let sy = 0;
  for (const p of pts) {
    sx += p.x;
    sy += p.y;
  }
  return { x: sx / pts.length, y: sy / pts.length };
}

/** Resample a closed polygon to exactly `count` evenly spaced points. */
export function resampleClosed(pts: Point[], count: number): Point[] {
  const n = pts.length;
  const seg: number[] = new Array(n);
  let total = 0;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    seg[i] = d;
    total += d;
  }
  const step = total / count;
  const out: Point[] = [];
  let i = 0;
  let acc = 0;
  for (let k = 0; k < count; k++) {
    const target = k * step;
    while (acc + seg[i] < target && i < n - 1) {
      acc += seg[i];
      i++;
    }
    const a = pts[i];
    const b = pts[(i + 1) % n];
    const segLen = seg[i] || 1;
    const t = (target - acc) / segLen;
    out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  }
  return out;
}

function centerAndNormalize(pts: Point[]): Point[] {
  const c = centroid(pts);
  const centered = pts.map((p) => ({ x: p.x - c.x, y: p.y - c.y }));
  let sq = 0;
  for (const p of centered) sq += p.x * p.x + p.y * p.y;
  const rms = Math.sqrt(sq / centered.length) || 1;
  return centered.map((p) => ({ x: p.x / rms, y: p.y / rms }));
}

const formCache = new Map<string, Point[]>();

/** Unit-radius outline of a form, centroid-centered, RMS = 1. Cached. */
export function coreOutline(form: CoreFormId, points: number = CORE_POINTS): Point[] {
  const key = `${form}:${points}`;
  const cached = formCache.get(key);
  if (cached) return cached;

  const raw = form === 'arch' ? rawArchPoints(points * 4) : rawRadialPoints(form, points * 4);
  const normalized = centerAndNormalize(resampleClosed(raw, points));
  formCache.set(key, normalized);
  return normalized;
}

/** Pointwise interpolation between two outlines of equal length. */
export function mixOutlines(a: Point[], b: Point[], t: number): Point[] {
  if (t <= 0) return a.map((p) => ({ ...p }));
  if (t >= 1) return b.map((p) => ({ ...p }));
  const clamped = t;
  const out = new Array<Point>(a.length);
  for (let i = 0; i < a.length; i++) {
    out[i] = {
      x: a[i].x + (b[i].x - a[i].x) * clamped,
      y: a[i].y + (b[i].y - a[i].y) * clamped,
    };
  }
  return out;
}

/** Build the mixed outline for a morph t in [0,1] between two forms. */
export function outlineFor(from: CoreFormId, to: CoreFormId, t: number, points: number = CORE_POINTS): Point[] {
  if (from === to) return coreOutline(from, points);
  return mixOutlines(coreOutline(from, points), coreOutline(to, points), t);
}
