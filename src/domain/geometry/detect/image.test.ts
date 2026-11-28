import { describe, expect, it } from 'vitest';
import type { Raster } from '../../image/pixels';
import { blur, colourAt, downscale, edgeMap } from './image';

const solid = (w: number, h: number, rgb: [number, number, number]): Raster => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) data.set([...rgb, 255], i * 4);
  return { w, h, data };
};

describe('downscale', () => {
  it('keeps a small image as it is', () => {
    const img = downscale(solid(400, 300, [10, 20, 30]));
    expect([img.w, img.h, img.scale]).toEqual([400, 300, 1]);
    expect(Array.from(img.rgb.slice(0, 3))).toEqual([10, 20, 30]);
  });

  it('averages blocks down to a long side near 640', () => {
    const r = solid(3000, 2000, [0, 0, 0]);
    r.data.fill(255, 0, 4 * 5);
    const img = downscale(r);
    expect(img.scale).toBe(5);
    expect([img.w, img.h]).toEqual([600, 400]);
    expect(img.rgb[0]).toBeCloseTo(255 / 5, 5);
    expect(img.rgb[3]).toBe(0);
  });
});

describe('blur', () => {
  it('spreads a bright pixel over its neighbours and keeps the mean on the border', () => {
    const base = downscale(solid(5, 5, [0, 0, 0]));
    base.rgb[(2 * 5 + 2) * 3] = 90;
    const out = blur(base);
    expect(out.rgb[(2 * 5 + 2) * 3]).toBeCloseTo(10, 5);
    expect(out.rgb[(1 * 5 + 1) * 3]).toBeCloseTo(10, 5);
    expect(out.rgb[0]).toBe(0);
    const flat = blur(downscale(solid(4, 4, [50, 60, 70])));
    expect(Array.from(flat.rgb.slice(0, 3))).toEqual([50, 60, 70]);
  });
});

describe('edgeMap', () => {
  const step = () => {
    const r = solid(20, 20, [0, 0, 0]);
    for (let y = 0; y < 20; y++)
      for (let x = 10; x < 20; x++)
        r.data.set([200, 200, 200, 255], (y * 20 + x) * 4);
    return downscale(r);
  };

  it('is strongest across a vertical step, with a horizontal gradient', () => {
    const e = edgeMap(step());
    const at = (x: number, y: number) => y * 20 + x;
    expect(e.mag[at(9, 10)]).toBeGreaterThan(150);
    expect(e.mag[at(5, 10)]).toBe(0);
    expect(e.dir[at(9, 10)]).toBeCloseTo(0, 5);
    expect(e.mag[at(0, 10)]).toBe(0);
  });

  it('reports a horizontal step as a vertical gradient and reads colour, not grey', () => {
    const r = solid(20, 20, [0, 0, 0]);
    for (let y = 10; y < 20; y++)
      for (let x = 0; x < 20; x++)
        r.data.set([0, 0, 200, 255], (y * 20 + x) * 4);
    const e = edgeMap(downscale(r));
    expect(e.mag[10 * 20 + 5]).toBeGreaterThan(100);
    expect(e.dir[10 * 20 + 5]).toBeCloseTo(Math.PI / 2, 5);
  });
});

describe('colourAt', () => {
  it('interpolates and clamps', () => {
    const r = solid(2, 1, [0, 0, 0]);
    r.data.set([100, 50, 0, 255], 4);
    const img = downscale(r);
    const out = new Float32Array(3);
    colourAt(img, 0.5, 0, out);
    expect(Array.from(out)).toEqual([50, 25, 0]);
    colourAt(img, 9, -4, out);
    expect(Array.from(out)).toEqual([100, 50, 0]);
  });
});
