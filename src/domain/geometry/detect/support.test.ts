import { describe, expect, it } from 'vitest';
import type { Quad } from '../quad';
import type { Working } from './image';
import { refineQuad } from './refine';
import { COARSE, sideSupport } from './support';

const W = 200;
const H = 140;

/** A card of colour `inside` on `outside`, with a notch of background cut out of one side. */
function scene(
  card: Quad,
  inside: number,
  outside: number,
  notch?: { x0: number; x1: number },
): Working {
  const rgb = new Float32Array(W * H * 3);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const on =
        x >= card[0].x &&
        x < card[1].x &&
        y >= card[0].y &&
        y < card[3].y &&
        !(notch && y < card[0].y + 6 && x >= notch.x0 && x < notch.x1);
      rgb.fill(on ? inside : outside, (y * W + x) * 3, (y * W + x) * 3 + 3);
    }
  }
  return { w: W, h: H, rgb, scale: 1 };
}

const box = (x0: number, y0: number, x1: number, y1: number): Quad => [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
];

describe('sideSupport', () => {
  const card = box(40, 30, 160, 110);

  it('is full on a card edge and empty on flat ground', () => {
    const s = sideSupport(scene(card, 230, 40), card);
    expect([s.weakest, s.mean, s.gap]).toEqual([1, 1, 0]);
    const flat = sideSupport(scene(card, 40, 40), card);
    expect([flat.weakest, flat.mean]).toEqual([0, 0]);
  });

  it('works the same for a dark card on a light ground', () => {
    expect(sideSupport(scene(card, 30, 220), card).weakest).toBe(1);
  });

  it('forgives an edge a pixel or two off', () => {
    expect(
      sideSupport(scene(card, 230, 40), box(42, 28, 158, 112)).weakest,
    ).toBe(1);
  });

  it('counts only weakly different colours below the contrast floor', () => {
    expect(sideSupport(scene(card, 43, 40), card).weakest).toBe(0);
  });

  it('reports the longest unsupported stretch of a side', () => {
    const s = sideSupport(scene(card, 230, 40, { x0: 70, x1: 110 }), card);
    expect(s.weakest).toBeLessThan(1);
    expect(s.gap).toBeGreaterThan(0.25);
    expect(s.gap).toBeLessThan(0.5);
  });

  it('samples more coarsely on request and still agrees', () => {
    const s = sideSupport(scene(card, 230, 40), card, COARSE);
    expect(s.weakest).toBe(1);
  });
});

describe('refineQuad', () => {
  const card = box(40, 30, 160, 110);
  const img = scene(card, 230, 40);
  const edge = box(39.5, 29.5, 159.5, 109.5);

  it('slides a misplaced quad onto the edge', () => {
    const off = box(44, 27, 164, 106);
    const out = refineQuad(img, off);
    out.forEach((p, i) => {
      expect(Math.abs(p.x - edge[i]!.x)).toBeLessThan(1.01);
      expect(Math.abs(p.y - edge[i]!.y)).toBeLessThan(1.01);
    });
  });

  it('leaves a quad that is already on the edge', () => {
    const out = refineQuad(img, card);
    out.forEach((p, i) => {
      expect(Math.abs(p.x - edge[i]!.x)).toBeLessThan(1);
      expect(Math.abs(p.y - edge[i]!.y)).toBeLessThan(1);
    });
  });
});
