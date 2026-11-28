import { describe, expect, it } from 'vitest';
import { findLines, type EdgeMap } from './hough';

const W = 200;
const H = 120;

/** A one-pixel outline of an axis-aligned rectangle, gradients pointing across each side. */
function outline(x0: number, y0: number, x1: number, y1: number): EdgeMap {
  const mag = new Float32Array(W * H);
  const dir = new Float32Array(W * H);
  const put = (x: number, y: number, d: number) => {
    mag[y * W + x] = 100;
    dir[y * W + x] = d;
  };
  for (let x = x0; x <= x1; x++) {
    put(x, y0, Math.PI / 2);
    put(x, y1, Math.PI / 2);
  }
  for (let y = y0; y <= y1; y++) {
    put(x0, y, 0);
    put(x1, y, 0);
  }
  return { w: W, h: H, mag, dir };
}

describe('findLines', () => {
  const lines = findLines(outline(30, 20, 170, 100), 50, 10, 20);

  it('finds the four sides', () => {
    const rounded = lines
      .slice(0, 4)
      .map((l) => [
        Math.round((l.theta * 180) / Math.PI) % 180,
        Math.abs(Math.round(l.rho)),
      ]);
    expect(rounded.sort()).toEqual([
      [0, 170],
      [0, 30],
      [90, 100],
      [90, 20],
    ]);
  });

  it('ranks by votes and respects the limit', () => {
    expect(findLines(outline(30, 20, 170, 100), 50, 2, 20)).toHaveLength(2);
    const votes = lines.map((l) => l.votes);
    expect(votes).toEqual([...votes].sort((a, b) => b - a));
  });

  it('ignores edges below the threshold and weak peaks', () => {
    expect(findLines(outline(30, 20, 170, 100), 150, 10, 20)).toEqual([]);
    expect(findLines(outline(30, 20, 170, 100), 50, 10, 1e6)).toEqual([]);
  });

  it('keeps a line near vertical as one line on both sides of the wrap', () => {
    const mag = new Float32Array(W * H);
    const dir = new Float32Array(W * H);
    for (let y = 10; y < 110; y++) {
      const x = Math.round(100 + (y - 60) * Math.tan(0.01));
      mag[y * W + x] = 100;
      dir[y * W + x] = Math.PI - 0.01;
    }
    const found = findLines({ w: W, h: H, mag, dir }, 50, 10, 20);
    expect(found.filter((l) => l.votes > 100)).toHaveLength(1);
  });

  it('places a line that falls between two 1° bins between them', () => {
    const mag = new Float32Array(W * H);
    const dir = new Float32Array(W * H);
    const normal = (105.5 * Math.PI) / 180;
    const [c, n] = [Math.cos(normal), Math.sin(normal)];
    for (let t = -90; t <= 90; t += 0.25) {
      const x = Math.round(100 + c * 0 - n * t);
      const y = Math.round(60 + n * 0 + c * t);
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      mag[y * W + x] = 100;
      dir[y * W + x] = normal;
    }
    const [line] = findLines({ w: W, h: H, mag, dir }, 50, 1, 20);
    const degrees = (line!.theta * 180) / Math.PI;
    expect(Math.abs(degrees - 105.5)).toBeLessThan(0.35);
    expect(Math.abs(line!.rho - (100 * c + 60 * n))).toBeLessThan(1);
  });
});
