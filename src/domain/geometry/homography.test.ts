import { describe, expect, it } from 'vitest';
import { makeCard } from '../../../tests/support/synth';
import { psnr } from '../../../tests/support/psnr';
import type { Raster } from '../image/pixels';
import {
  CARD_H,
  CARD_W,
  solveHomography,
  warpToCard,
  warpToSize,
} from './homography';
import type { Point, Quad } from './quad';

const apply = (m: Float64Array, p: Point): Point => {
  const w = m[6]! * p.x + m[7]! * p.y + m[8]!;
  return {
    x: (m[0]! * p.x + m[1]! * p.y + m[2]!) / w,
    y: (m[3]! * p.x + m[4]! * p.y + m[5]!) / w,
  };
};

const cardQuad: Quad = [
  { x: 0, y: 0 },
  { x: CARD_W - 1, y: 0 },
  { x: CARD_W - 1, y: CARD_H - 1 },
  { x: 0, y: CARD_H - 1 },
];

function project(card: Raster, q: Quad, w: number, h: number): Raster {
  const inv = solveHomography(q, cardQuad);
  const data = new Uint8ClampedArray(w * h * 4).fill(128);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = apply(inv, { x, y });
      if (p.x < 0 || p.y < 0 || p.x > CARD_W - 1 || p.y > CARD_H - 1) continue;
      const x0 = Math.min(Math.floor(p.x), CARD_W - 2);
      const y0 = Math.min(Math.floor(p.y), CARD_H - 2);
      const fx = p.x - x0;
      const fy = p.y - y0;
      for (let k = 0; k < 4; k++) {
        const at = (dx: number, dy: number): number =>
          card.data[((y0 + dy) * CARD_W + x0 + dx) * 4 + k]!;
        data[(y * w + x) * 4 + k] =
          at(0, 0) * (1 - fx) * (1 - fy) +
          at(1, 0) * fx * (1 - fy) +
          at(0, 1) * (1 - fx) * fy +
          at(1, 1) * fx * fy;
      }
    }
  }
  return { w, h, data };
}

describe('solveHomography', () => {
  it('maps the identity quad onto itself', () => {
    const m = solveHomography(cardQuad, cardQuad);
    for (const p of [...cardQuad, { x: 500, y: 300 }, { x: 1, y: 1079 }]) {
      const r = apply(m, p);
      expect(r.x).toBeCloseTo(p.x, 9);
      expect(r.y).toBeCloseTo(p.y, 9);
    }
    expect(m[8]).toBeCloseTo(1, 12);
  });

  it('maps every source corner to its destination corner', () => {
    const dst: Quad = [
      { x: 130, y: 60 },
      { x: 1900, y: 140 },
      { x: 1820, y: 1200 },
      { x: 90, y: 1100 },
    ];
    const m = solveHomography(cardQuad, dst);
    cardQuad.forEach((p, i) => {
      const r = apply(m, p);
      expect(r.x).toBeCloseTo(dst[i]!.x, 6);
      expect(r.y).toBeCloseTo(dst[i]!.y, 6);
    });
  });
});

describe('solveHomography exactness', () => {
  it('rounds a small quad to the nearest fraction, taking the first of equal pivots', () => {
    const src: Quad = [
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      { x: 4, y: 3 },
      { x: 0, y: 3 },
    ];
    const dst: Quad = [
      { x: 1, y: 1 },
      { x: 9, y: 2 },
      { x: 8, y: 7 },
      { x: 0, y: 5 },
    ];
    const m = solveHomography(src, dst);
    expect(m[3]).toBe(13 / 84);
    expect(m[8]).toBe(1);
  });
});

describe('solveHomography degenerate input', () => {
  it('throws when three corners are collinear', () => {
    const flat: Quad = [
      { x: 0, y: 0 },
      { x: 50, y: 0 },
      { x: 100, y: 0 },
      { x: 0, y: 100 },
    ];
    expect(() => solveHomography(flat, cardQuad)).toThrow('degenerate quad');
  });

  it('accepts a pivot of exactly 1e-12', () => {
    const tiny: Quad = [
      { x: 0, y: 0 },
      { x: 1e-12, y: 0 },
      { x: 1e-12, y: 1e-12 },
      { x: 0, y: 1e-12 },
    ];
    expect(() => solveHomography(tiny, cardQuad)).not.toThrow();
  });
});

describe('warpToCard', () => {
  it('returns a CARD_W x CARD_H raster', () => {
    const data = new Uint8ClampedArray(400).fill(200);
    for (let i = 3; i < 400; i += 4) data[i] = 255;
    const img: Raster = { w: 10, h: 10, data };
    const out = warpToCard(img, [
      { x: 0, y: 0 },
      { x: 9, y: 0 },
      { x: 9, y: 9 },
      { x: 0, y: 9 },
    ]);
    expect([out.w, out.h, out.data.length]).toEqual([
      CARD_W,
      CARD_H,
      CARD_W * CARD_H * 4,
    ]);
    expect(out.data.every((v, i) => v === (i % 4 === 3 ? 255 : 200))).toBe(
      true,
    );
  });

  it('recovers a perspective-projected synthetic card with PSNR >= 30 dB', () => {
    const card = makeCard(1);
    const q: Quad = [
      { x: 110, y: 70 },
      { x: 1820, y: 130 },
      { x: 1760, y: 1170 },
      { x: 60, y: 1120 },
    ];
    const photo = project(card, q, 1900, 1250);
    const back = warpToCard(photo, q);
    expect(psnr(card, back)).toBeGreaterThanOrEqual(30);
  });
});

describe('warpToSize', () => {
  it('straightens the quad onto a raster of the requested size', () => {
    const src = makeCard(2);
    const small = warpToSize(
      src,
      [
        { x: 0, y: 0 },
        { x: CARD_W - 1, y: 0 },
        { x: CARD_W - 1, y: CARD_H - 1 },
        { x: 0, y: CARD_H - 1 },
      ],
      240,
      151,
    );
    expect([small.w, small.h, small.data.length]).toEqual([
      240,
      151,
      240 * 151 * 4,
    ]);
    const corner = (x: number, y: number) => src.data[(y * CARD_W + x) * 4];
    expect(small.data[0]).toBe(corner(0, 0));
    const last = (240 * 151 - 1) * 4;
    expect(small.data[last]).toBe(corner(CARD_W - 1, CARD_H - 1));
  });
});

describe('warpToCard for a passport', () => {
  it('straightens to the TD3 page size', () => {
    const src = { w: 40, h: 30, data: new Uint8ClampedArray(40 * 30 * 4) };
    const quad: Quad = [
      { x: 2, y: 2 },
      { x: 38, y: 2 },
      { x: 38, y: 28 },
      { x: 2, y: 28 },
    ];
    const page = warpToCard(src, quad, 'passport');
    expect([page.w, page.h]).toEqual([1712, 1205]);
    expect(page.h / page.w).toBeCloseTo(88 / 125, 3);
    expect(warpToCard(src, quad).h).toBe(1080);
  });
});
