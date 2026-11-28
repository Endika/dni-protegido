import { describe, expect, it } from 'vitest';
import { blockScale, maskDelta } from './perceptual';

describe('blockScale', () => {
  it.each([
    [0, 0.6],
    [6, 0.6],
    [7.2, 0.6],
    [9.6, 0.8],
    [12, 1],
    [16.8, 1.4],
    [40, 1.4],
  ])('std %f scales by %f', (std, scale) => {
    expect(blockScale(std)).toBeCloseTo(scale, 6);
  });
});

describe('maskDelta', () => {
  const w = 20;
  const h = 18;
  const delta = new Float32Array(w * h).fill(2);

  it('damps the mark on a flat raster', () => {
    const out = maskDelta(delta, new Float32Array(w * h).fill(100), w, h);
    expect(Array.from(new Set(out))).toEqual([Math.fround(1.2)]);
  });

  it('boosts the mark on a high-contrast block and treats blocks independently', () => {
    const luma = new Float32Array(w * h).fill(100);
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++)
        luma[y * w + x] = (x + y) % 2 === 0 ? 0 : 200;
    }
    const out = maskDelta(delta, luma, w, h);
    expect(out[0]).toBeCloseTo(2.8, 5);
    expect(out[15 * w + 15]).toBeCloseTo(2.8, 5);
    expect(out[w]).toBeCloseTo(2.8, 5);
    expect(out[16]).toBeCloseTo(1.2, 5);
    expect(out[16 * w]).toBeCloseTo(1.2, 5);
    expect(out[17 * w + 19]).toBeCloseTo(1.2, 5);
  });

  it('measures the edge blocks over their own pixels only', () => {
    const luma = new Float32Array(w * h).fill(100);
    for (let y = 16; y < h; y++) {
      for (let x = 16; x < w; x++)
        luma[y * w + x] = (x + y) % 2 === 0 ? 0 : 200;
    }
    expect(maskDelta(delta, luma, w, h)[17 * w + 18]).toBeCloseTo(2.8, 5);
  });
});
