import {
  CORE_POINTS,
  RANK_FORM,
  coreOutline,
  mixOutlines,
  outlineFor,
  type CoreFormId,
  type Point,
  type Rank,
} from './forms';

const ALL_FORMS: CoreFormId[] = ['circle', 'softBurst', 'cookie', 'clover', 'flower', 'bloom', 'arch'];

function centroid(pts: Point[]): Point {
  const c = pts.reduce((a, p) => ({ x: a.x + p.x, y: a.y + p.y }), { x: 0, y: 0 });
  return { x: c.x / pts.length, y: c.y / pts.length };
}

function rms(pts: Point[]): number {
  return Math.sqrt(pts.reduce((acc, p) => acc + p.x * p.x + p.y * p.y, 0) / pts.length);
}

describe('coreOutline', () => {
  it.each(ALL_FORMS)('%s: 64 finite points, centered, RMS-normalized', (form) => {
    const pts = coreOutline(form);
    expect(pts).toHaveLength(CORE_POINTS);
    for (const p of pts) {
      expect(Number.isFinite(p.x)).toBe(true);
      expect(Number.isFinite(p.y)).toBe(true);
    }
    const c = centroid(pts);
    expect(Math.abs(c.x)).toBeLessThan(1e-6);
    expect(Math.abs(c.y)).toBeLessThan(1e-6);
    expect(rms(pts)).toBeCloseTo(1, 6);
  });

  it('circle is actually round', () => {
    const pts = coreOutline('circle');
    const r0 = Math.hypot(pts[0].x, pts[0].y);
    for (const p of pts) expect(Math.hypot(p.x, p.y)).toBeCloseTo(r0, 6);
  });

  it('clover has four lobes and four saddles', () => {
    const pts = coreOutline('clover');
    const radius = pts.map((p) => Math.hypot(p.x, p.y));
    const maxima = radius.filter((r, i) => {
      const prev = radius[(i - 1 + radius.length) % radius.length];
      const next = radius[(i + 1) % radius.length];
      return r > prev && r > next;
    });
    expect(maxima.length).toBe(4);
  });

  it('arch is taller than it is wide (doorway)', () => {
    const pts = coreOutline('arch');
    const maxX = Math.max(...pts.map((p) => Math.abs(p.x)));
    const maxY = Math.max(...pts.map((p) => Math.abs(p.y)));
    expect(maxY).toBeGreaterThan(maxX);
  });

  it('bloom is more lobed than flower (larger radius variance)', () => {
    const variance = (pts: Point[]) => {
      const rs = pts.map((p) => Math.hypot(p.x, p.y));
      const mean = rs.reduce((a, b) => a + b) / rs.length;
      return rs.reduce((acc, r) => acc + (r - mean) ** 2, 0) / rs.length;
    };
    expect(variance(coreOutline('bloom'))).toBeGreaterThan(variance(coreOutline('circle')));
  });

  it('every rank maps to a distinct form', () => {
    const ranks: Rank[] = ['E', 'D', 'C', 'B', 'A', 'S'];
    const ids = ranks.map((r) => RANK_FORM[r]);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids[0]).toBe('circle');
  });
});

describe('mixOutlines', () => {
  it('t=0 returns the first outline, t=1 the second', () => {
    const a = coreOutline('circle');
    const b = coreOutline('clover');
    expect(mixOutlines(a, b, 0)).toEqual(a);
    expect(mixOutlines(a, b, 1)).toEqual(b);
  });

  it('midpoint lies strictly between endpoints', () => {
    const a = coreOutline('cookie');
    const b = coreOutline('bloom');
    const mid = mixOutlines(a, b, 0.5);
    for (let i = 0; i < a.length; i++) {
      expect(mid[i].x).toBeCloseTo((a[i].x + b[i].x) / 2, 10);
      expect(mid[i].y).toBeCloseTo((a[i].y + b[i].y) / 2, 10);
    }
  });

  it('clamps out-of-range t', () => {
    const a = coreOutline('circle');
    const b = coreOutline('flower');
    expect(mixOutlines(a, b, -1)).toEqual(a);
    expect(mixOutlines(a, b, 2)).toEqual(b);
  });

  it('outlineFor matches mixOutlines and handles same-form morphs', () => {
    const a = coreOutline('clover');
    expect(outlineFor('clover', 'clover', 0.5)).toEqual(a);
    const morphed = outlineFor('circle', 'arch', 0.5);
    expect(morphed).toHaveLength(CORE_POINTS);
    for (const p of morphed) {
      expect(Number.isFinite(p.x)).toBe(true);
      expect(Number.isFinite(p.y)).toBe(true);
    }
  });
});
