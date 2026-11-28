import { describe, expect, it } from 'vitest';
import type { Line } from './hough';
import { polygonArea, quadCandidates } from './quads';

const line = (theta: number, rho: number, votes = 100): Line => ({
  theta,
  rho,
  votes,
});
const W = 640;
const H = 480;
const ASPECT = [1.35, 1.82] as const;
const AREA = [0.03, 0.95] as const;

/** Sides of a 300 × 190 rectangle at (100, 100). */
const side = {
  left: line(0, 100),
  right: line(0, 400),
  top: line(Math.PI / 2, 100),
  bottom: line(Math.PI / 2, 290),
};

describe('quadCandidates', () => {
  it('builds the rectangle from its four sides, clockwise', () => {
    const [c] = quadCandidates(Object.values(side), W, H, ASPECT, AREA);
    const corners = c!.corners.map((p) => [Math.round(p.x), Math.round(p.y)]);
    expect(corners).toHaveLength(4);
    expect(corners).toEqual(
      expect.arrayContaining([
        [100, 100],
        [400, 100],
        [400, 290],
        [100, 290],
      ]),
    );
    const turn = (a: number[], b: number[], d: number[]) =>
      (b[0]! - a[0]!) * (d[1]! - b[1]!) - (b[1]! - a[1]!) * (d[0]! - b[0]!);
    expect(turn(corners[0]!, corners[1]!, corners[2]!)).toBeGreaterThan(0);
    expect(c!.votes).toBe(400);
    expect(polygonArea(c!.corners)).toBeCloseTo(300 * 190, 0);
  });

  it('works for lines on either side of the angle wrap', () => {
    const wrapped = [
      line(0.02, 100),
      line(Math.PI - 0.02, -400),
      side.top,
      side.bottom,
    ];
    expect(quadCandidates(wrapped, W, H, ASPECT, AREA)).toHaveLength(1);
  });

  it('rejects rectangles of the wrong shape or size', () => {
    const square = [side.left, line(0, 290), side.top, side.bottom];
    expect(quadCandidates(square, W, H, ASPECT, AREA)).toEqual([]);
    expect(
      quadCandidates(Object.values(side), W, H, ASPECT, [0.5, 0.95]),
    ).toEqual([]);
    expect(
      quadCandidates(Object.values(side), W, H, ASPECT, [0.03, 0.1]),
    ).toEqual([]);
  });

  it('needs two parallel pairs that cross at a right angle', () => {
    const skewed = [
      side.left,
      side.right,
      line(Math.PI / 2 - 0.5, 100),
      line(Math.PI / 2 - 0.5, 300),
    ];
    expect(quadCandidates(skewed, W, H, ASPECT, AREA)).toEqual([]);
    expect(quadCandidates([side.left, side.right], W, H, ASPECT, AREA)).toEqual(
      [],
    );
  });

  it('drops lines that are too close to be opposite sides', () => {
    const thin = [side.left, line(0, 110), side.top, side.bottom];
    expect(quadCandidates(thin, W, H, ASPECT, AREA)).toEqual([]);
  });

  it('drops corners far outside the image', () => {
    const outside = [line(0, 100), line(0, 900), side.top, side.bottom];
    expect(quadCandidates(outside, W, H, ASPECT, AREA)).toEqual([]);
  });

  it('copes with a perspective view', () => {
    const through = (a: [number, number], b: [number, number]): Line => {
      const theta = Math.atan2(b[0] - a[0], -(b[1] - a[1]));
      const t = ((theta % Math.PI) + Math.PI) % Math.PI;
      return line(t, a[0] * Math.cos(t) + a[1] * Math.sin(t));
    };
    const tilted = [
      through([120, 100], [380, 110]),
      through([380, 110], [420, 300]),
      through([420, 300], [90, 290]),
      through([90, 290], [120, 100]),
    ];
    expect(quadCandidates(tilted, W, H, [1.2, 2.2], AREA)).toHaveLength(1);
  });
});
