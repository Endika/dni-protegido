import type { Raster } from '../image/pixels';

export type ZoneId =
  | 'signature'
  | 'photo'
  | 'issueDate'
  | 'expiryDate'
  | 'birthDate'
  | 'can'
  | 'idesp'
  | 'personalNumber'
  | 'authority'
  | 'mrz'
  | 'parents'
  | 'birthplace'
  | 'address'
  | 'custom';

/** Normalized 0..1 relative to the card. */
export type Rect = { x: number; y: number; w: number; h: number };

export interface Box {
  readonly id: string;
  readonly zone: ZoneId;
  readonly rect: Rect;
  readonly on: boolean;
}

const EPS = 1e-9;

const clamp = (v: number, lo: number, hi: number): number =>
  Math.min(hi, Math.max(lo, v));

const clampRect = (r: Rect): Rect => {
  const x = clamp(r.x, 0, 1);
  const y = clamp(r.y, 0, 1);
  return { x, y, w: clamp(r.w, 0, 1 - x), h: clamp(r.h, 0, 1 - y) };
};

export const toggleBox = (boxes: readonly Box[], id: string): Box[] =>
  boxes.map((b) => (b.id === id ? { ...b, on: !b.on } : b));

export const moveBox = (b: Box, dx: number, dy: number): Box => ({
  ...b,
  rect: {
    ...b.rect,
    x: clamp(b.rect.x + dx, 0, 1 - b.rect.w),
    y: clamp(b.rect.y + dy, 0, 1 - b.rect.h),
  },
});

export const resizeBox = (b: Box, rect: Rect): Box => ({
  ...b,
  rect: clampRect(rect),
});

export const addCustomBox = (boxes: readonly Box[], rect: Rect): Box[] => [
  ...boxes,
  {
    id: `custom-${boxes.filter((b) => b.zone === 'custom').length + 1}`,
    zone: 'custom',
    rect: clampRect(rect),
    on: true,
  },
];

/** Pixel span [start, end) that covers every pixel the interval touches. */
const span = (start: number, size: number, max: number): [number, number] => [
  clamp(Math.floor(start * max + EPS), 0, max),
  clamp(Math.ceil((start + size) * max - EPS), 0, max),
];

export function applyBoxes(
  r: Raster,
  boxes: readonly Box[],
  fill: [number, number, number],
): Raster {
  const data = new Uint8ClampedArray(r.data);
  for (const { rect, on } of boxes) {
    if (!on) continue;
    const [x0, x1] = span(rect.x, rect.w, r.w);
    const [y0, y1] = span(rect.y, rect.h, r.h);
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const i = (y * r.w + x) * 4;
        data[i] = fill[0];
        data[i + 1] = fill[1];
        data[i + 2] = fill[2];
        data[i + 3] = 255;
      }
    }
  }
  return { w: r.w, h: r.h, data };
}

export const setCovered = (
  boxes: readonly Box[],
  ids: readonly string[],
  on: boolean,
): Box[] => boxes.map((b) => (ids.includes(b.id) ? { ...b, on } : b));
