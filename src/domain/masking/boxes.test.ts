import { describe, expect, it } from 'vitest';
import type { Raster } from '../image/pixels';
import {
  addCustomBox,
  applyBoxes,
  moveBox,
  resizeBox,
  setCovered,
  toggleBox,
  type Box,
} from './boxes';
import { templateFor } from './templates';

const front = templateFor('dni4', 'front');

const box = (
  id: string,
  x: number,
  y: number,
  w: number,
  h: number,
  on = true,
): Box => ({
  id,
  zone: 'custom',
  rect: { x, y, w, h },
  on,
});

const gradient = (w: number, h: number): Raster => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    data[i * 4] = i % 251;
    data[i * 4 + 1] = (i * 3) % 241;
    data[i * 4 + 2] = (i * 7) % 239;
    data[i * 4 + 3] = 17;
  }
  return { w, h, data };
};

const pixel = (r: Raster, x: number, y: number): number[] =>
  Array.from(r.data.slice((y * r.w + x) * 4, (y * r.w + x) * 4 + 4));

const filledPixels = (r: Raster, fill: number[]): string[] => {
  const out: string[] = [];
  for (let y = 0; y < r.h; y++) {
    for (let x = 0; x < r.w; x++) {
      if (pixel(r, x, y).join() === [...fill, 255].join())
        out.push(`${x},${y}`);
    }
  }
  return out;
};

describe('applyBoxes', () => {
  const fill: [number, number, number] = [9, 8, 7];

  it('fills every pixel of an on box with an opaque solid colour', () => {
    const out = applyBoxes(
      gradient(40, 20),
      [box('a', 0.25, 0.5, 0.5, 0.25)],
      fill,
    );
    const pixels = filledPixels(out, fill);
    expect(pixels).toHaveLength(20 * 5);
    expect(pixels).toContain('10,10');
    expect(pixels).toContain('29,14');
  });

  it('leaves pixels outside on boxes and inside off boxes untouched', () => {
    const src = gradient(40, 20);
    const out = applyBoxes(
      src,
      [box('on', 0, 0, 0.25, 0.5), box('off', 0.5, 0.5, 0.5, 0.5, false)],
      fill,
    );
    for (let y = 0; y < 20; y++) {
      for (let x = 0; x < 40; x++) {
        const inside = x < 10 && y < 10;
        expect(pixel(out, x, y)).toEqual(
          inside ? [9, 8, 7, 255] : pixel(src, x, y),
        );
      }
    }
  });

  it('does not mutate the source raster', () => {
    const src = gradient(8, 8);
    const copy = new Uint8ClampedArray(src.data);
    applyBoxes(src, [box('a', 0, 0, 1, 1)], fill);
    expect(src.data).toEqual(copy);
  });

  it.each([
    [
      'floors the start and ceils the end',
      box('a', 0.26, 0.51, 0.1, 0.1),
      'x 2..3 y 5..6',
    ],
    [
      'covers a box thinner than a pixel',
      box('a', 0.55, 0.55, 0.001, 0.001),
      'x 5..5 y 5..5',
    ],
    [
      'keeps exact boundaries exact',
      box('a', 0.3, 0.1, 0.4, 0.2),
      'x 3..6 y 1..2',
    ],
    [
      'clamps a box sticking out of the raster',
      box('a', 0.8, 0.8, 0.5, 0.5),
      'x 8..9 y 8..9',
    ],
    [
      'clamps negative origins',
      box('a', -0.2, -0.2, 0.3, 0.3),
      'x 0..0 y 0..0',
    ],
  ])('%s', (_name, b, expected) => {
    const out = applyBoxes(gradient(10, 10), [b], fill);
    const pts = filledPixels(out, fill).map(
      (p) => p.split(',').map(Number) as [number, number],
    );
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    const range = (v: number[]) => `${Math.min(...v)}..${Math.max(...v)}`;
    expect(`x ${range(xs)} y ${range(ys)}`).toBe(expected);
    const [wx, wy] = expected
      .match(/\d+\.\.\d+/g)!
      .map((s) => s.split('..').map(Number)) as [number[], number[]];
    expect(pts).toHaveLength((wx![1]! - wx![0]! + 1) * (wy![1]! - wy![0]! + 1));
  });

  it('is not thrown off by float error at exact pixel boundaries', () => {
    const out = applyBoxes(gradient(10, 1), [box('a', 0.3, 0, 0.3, 1)], fill);
    expect(filledPixels(out, fill)).toEqual(['3,0', '4,0', '5,0']);
  });
});

describe('toggleBox', () => {
  it('flips only the named box and returns a new array', () => {
    const boxes = [
      box('a', 0, 0, 0.1, 0.1),
      box('b', 0.2, 0.2, 0.1, 0.1, false),
    ];
    const out = toggleBox(boxes, 'b');
    expect(out).not.toBe(boxes);
    expect(out.map((b) => b.on)).toEqual([true, true]);
    expect(boxes[1]!.on).toBe(false);
    expect(toggleBox(out, 'a').map((b) => b.on)).toEqual([false, true]);
  });
});

describe('moveBox', () => {
  it.each([
    ['inside', 0.1, 0.1, 0.05, -0.05, { x: 0.15, y: 0.05 }],
    ['left and top edge', 0.1, 0.1, -0.5, -0.5, { x: 0, y: 0 }],
    ['right and bottom edge', 0.1, 0.1, 5, 5, { x: 0.8, y: 0.7 }],
  ])('%s', (_name, x, y, dx, dy, expected) => {
    const moved = moveBox(box('a', x, y, 0.2, 0.3), dx, dy);
    expect(moved.rect.x).toBeCloseTo(expected.x, 12);
    expect(moved.rect.y).toBeCloseTo(expected.y, 12);
    expect(moved.rect.w).toBe(0.2);
    expect(moved.rect.h).toBe(0.3);
  });
});

describe('resizeBox', () => {
  it.each([
    [
      'inside',
      { x: 0.1, y: 0.2, w: 0.3, h: 0.4 },
      { x: 0.1, y: 0.2, w: 0.3, h: 0.4 },
    ],
    [
      'past the right and bottom edges',
      { x: 0.5, y: 0.5, w: 2, h: 2 },
      { x: 0.5, y: 0.5, w: 0.5, h: 0.5 },
    ],
    [
      'negative origin',
      { x: -1, y: -1, w: 0.3, h: 0.3 },
      { x: 0, y: 0, w: 0.3, h: 0.3 },
    ],
    [
      'origin beyond the card',
      { x: 3, y: 3, w: 0.3, h: 0.3 },
      { x: 1, y: 1, w: 0, h: 0 },
    ],
    [
      'negative size',
      { x: 0.1, y: 0.1, w: -0.3, h: -0.3 },
      { x: 0.1, y: 0.1, w: 0, h: 0 },
    ],
  ])('%s', (_name, rect, expected) => {
    const out = resizeBox(box('a', 0, 0, 0.1, 0.1), rect);
    expect(out.rect).toEqual(expected);
    expect(out.id).toBe('a');
  });
});

describe('addCustomBox', () => {
  it('appends an enabled custom box with a fresh id and clamps its rect', () => {
    const boxes: Box[] = [{ ...box('x', 0, 0, 0.1, 0.1), zone: 'mrz' }];
    const once = addCustomBox(boxes, { x: 0.9, y: 0.1, w: 0.5, h: 0.2 });
    const twice = addCustomBox(once, { x: 0.1, y: 0.1, w: 0.2, h: 0.2 });
    expect(boxes).toHaveLength(1);
    expect(twice.map((b) => b.id)).toEqual(['x', 'custom-1', 'custom-2']);
    const { rect, ...rest } = twice[1]!;
    expect(rest).toEqual({ id: 'custom-1', zone: 'custom', on: true });
    expect(rect).toMatchObject({ x: 0.9, y: 0.1, h: 0.2 });
    expect(rect.w).toBeCloseTo(0.1, 12);
  });
});

describe('setCovered', () => {
  it('switches exactly the given boxes', () => {
    const out = setCovered(front, ['photo'], true);
    expect(out.find((b) => b.id === 'photo')!.on).toBe(true);
    expect(out.filter((b) => b.on)).toHaveLength(
      front.filter((b) => b.on).length + 1,
    );
  });
});
