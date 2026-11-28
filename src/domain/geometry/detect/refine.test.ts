import { describe, expect, it } from 'vitest';
import type { Quad } from '../quad';
import type { Working } from './image';
import { edgeStrength, refineQuad } from './refine';

const W = 200;
const H = 140;

/** A bright card (x 40..160, y 30..110) on a dark ground, edges between pixels 39/40, 159/160, 29/30, 109/110. */
function card(inside = 230, outside = 40): Working {
  const rgb = new Float32Array(W * H * 3);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const on = x >= 40 && x < 160 && y >= 30 && y < 110;
      rgb.fill(on ? inside : outside, (y * W + x) * 3, (y * W + x) * 3 + 3);
    }
  return { w: W, h: H, rgb, scale: 1 };
}

const box = (x0: number, y0: number, x1: number, y1: number): Quad => [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
];
const EDGE = box(39.5, 29.5, 159.5, 109.5);

describe('refineQuad', () => {
  const img = card();

  it.each([
    ['already on the edge', box(40, 30, 160, 110)],
    ['four pixels right and three up', box(44, 27, 164, 107)],
    ['two pixels outside on every side', box(38, 28, 162, 112)],
    ['five pixels inside on every side', box(45, 35, 155, 105)],
  ])('puts a quad that is %s within a pixel of the edge', (_name, start) => {
    refineQuad(img, start).forEach((p, i) => {
      expect(Math.abs(p.x - EDGE[i]!.x)).toBeLessThan(1.01);
      expect(Math.abs(p.y - EDGE[i]!.y)).toBeLessThan(1.01);
    });
  });

  it('does not chase an edge more than five pixels away', () => {
    const [tl] = refineQuad(img, box(52, 42, 148, 98));
    expect(tl!.x).toBeGreaterThan(46);
  });

  it('keeps the order and the count of the corners', () => {
    const out = refineQuad(img, box(44, 27, 164, 107));
    expect(out).toHaveLength(4);
    expect(out[0]!.x).toBeLessThan(out[1]!.x);
    expect(out[0]!.y).toBeLessThan(out[3]!.y);
  });

  it('works for a dark card on a bright ground', () => {
    refineQuad(card(30, 220), box(44, 27, 164, 107)).forEach((p, i) => {
      expect(Math.abs(p.x - EDGE[i]!.x)).toBeLessThan(1.01);
    });
  });
});

describe('edgeStrength', () => {
  const img = card();
  const top = { a: { x: 40, y: 30 }, b: { x: 160, y: 30 } };

  it('peaks on the edge and fades to nothing away from it', () => {
    const at = (k: number) => edgeStrength(img, top, k, k);
    expect(at(0)).toBeGreaterThan(at(2));
    expect(at(2)).toBeGreaterThan(at(5));
    expect(at(12)).toBe(0);
  });

  it('is capped, so one very strong stretch cannot dominate', () => {
    expect(edgeStrength(img, top, 0, 0)).toBeLessThanOrEqual(120);
  });

  it('is zero on flat ground', () => {
    expect(edgeStrength(card(40, 40), top, 0, 0)).toBe(0);
  });
});
