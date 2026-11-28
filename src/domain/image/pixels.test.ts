import { describe, expect, it } from 'vitest';
import { addLumaDelta, luma, toGray, type Raster } from './pixels';

const raster = (w: number, h: number, rgba: number[]): Raster => ({
  w,
  h,
  data: new Uint8ClampedArray(rgba),
});

describe('pixels', () => {
  const src = raster(1, 3, [255, 0, 0, 200, 10, 20, 30, 7, 9, 9, 9, 1]);

  it('toGray sets R=G=B to the luma and keeps alpha', () => {
    const g = toGray(src);
    expect(g.w).toBe(1);
    expect(g.h).toBe(3);
    expect(Array.from(g.data)).toEqual([
      76, 76, 76, 200, 18, 18, 18, 7, 9, 9, 9, 1,
    ]);
  });

  it('luma returns Rec.601 weights per pixel', () => {
    const l = luma(src);
    expect(l[0]).toBeCloseTo(76.245, 3);
    expect(l[1]).toBeCloseTo(18.15, 3);
  });

  it('addLumaDelta adds equally to R,G,B, clamps and keeps alpha', () => {
    const out = addLumaDelta(src, new Float32Array([10, -15]));
    expect(Array.from(out.data)).toEqual([
      255, 10, 10, 200, 0, 5, 15, 7, 9, 9, 9, 1,
    ]);
    expect(Array.from(src.data)).toEqual([
      255, 0, 0, 200, 10, 20, 30, 7, 9, 9, 9, 1,
    ]);
  });
});
