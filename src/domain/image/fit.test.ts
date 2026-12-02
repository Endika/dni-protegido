import { describe, expect, it } from 'vitest';
import { fitLongSide } from './fit';

describe('fitLongSide', () => {
  it('never upscales or rounds an image within the maximum', () => {
    for (const [w, h] of [
      [1600, 1000],
      [3000, 1000.4],
    ] as const) {
      expect(fitLongSide(w, h, 3000)).toEqual({ w, h });
    }
  });

  it('keeps at least one pixel on the short side', () => {
    expect(fitLongSide(100000, 1, 3000)).toEqual({ w: 3000, h: 1 });
  });
});
