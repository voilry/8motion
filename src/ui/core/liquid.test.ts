import * as fs from 'node:fs';
import * as path from 'node:path';
import { clampFill, liquidBody, liquidSurface } from './liquid';

const base = { radius: 100, fill: 0.5, phase: 0 };

describe('liquidSurface', () => {
  it('sits at the vertical middle for fill=0.5', () => {
    const pts = liquidSurface(base);
    const avgY = pts.reduce((a, p) => a + p.y, 0) / pts.length;
    expect(Math.abs(avgY)).toBeLessThan(12); // sine averages ~0 around y=0
  });

  it('fill=1 puts the surface near the top, fill=0 near the bottom', () => {
    const top = liquidSurface({ ...base, fill: 1 });
    const bottom = liquidSurface({ ...base, fill: 0 });
    const topY = top.reduce((a, p) => a + p.y, 0) / top.length;
    const bottomY = bottom.reduce((a, p) => a + p.y, 0) / bottom.length;
    expect(topY).toBeLessThan(-80);
    expect(bottomY).toBeGreaterThan(80);
  });

  it('clamps out-of-range fill values', () => {
    expect(liquidSurface({ ...base, fill: 2 })).toEqual(liquidSurface({ ...base, fill: 1 }));
    expect(liquidSurface({ ...base, fill: -1 })).toEqual(liquidSurface({ ...base, fill: 0 }));
  });

  it('produces deterministic output for a fixed phase', () => {
    expect(liquidSurface(base)).toEqual(liquidSurface({ ...base, phase: 0 }));
    expect(liquidSurface({ ...base, phase: 1 })).not.toEqual(liquidSurface(base));
  });
});

describe('liquidBody', () => {
  it('closes below the visible area', () => {
    const body = liquidBody(base);
    const last = body[body.length - 1];
    expect(last.y).toBeGreaterThan(base.radius);
  });
});

describe('clampFill', () => {
  it('clamps to [0, 1]', () => {
    expect(clampFill(-0.5)).toBe(0);
    expect(clampFill(0.5)).toBe(0.5);
    expect(clampFill(2)).toBe(1);
  });
});

describe('worklet directives', () => {
  it('marks liquid math helpers callable from the Core UI-runtime worklet', () => {
    const source = fs.readFileSync(path.join(__dirname, 'liquid.ts'), 'utf8');
    for (const name of ['halfWidthAt', 'liquidSurface', 'liquidBody', 'clampFill']) {
      const match = new RegExp(`function\\s+${name}\\b[\\s\\S]{0,500}?\\{\\s*'worklet';`).test(source);
      expect({ name, worklet: match }).toEqual({ name, worklet: true });
    }
  });
});
