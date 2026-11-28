import { CARD_H, CARD_W } from '../geometry/homography';
import { luma, type Raster } from '../image/pixels';
import type { Rect } from '../masking/boxes';

export const GRID_X = 24;
const GRID_Y_SINGLE = 15;
const SUB = 8;
const BITS_PER_CELL = 3;
const DEAD_ZONE = 2;

export function gridFor(w: number, h: number): { gx: number; gy: number } {
  return {
    gx: GRID_X,
    gy: Math.round((GRID_Y_SINGLE * (h / w)) / (CARD_H / CARD_W)),
  };
}

function integral(src: Float32Array, w: number, h: number): Float64Array {
  const ii = new Float64Array((w + 1) * (h + 1));
  // Stryker disable next-line EqualityOperator: the extra pass only writes past the end of the typed array
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += src[y * w + x]!;
      ii[(y + 1) * (w + 1) + x + 1] = ii[y * (w + 1) + x + 1]! + row;
    }
  }
  return ii;
}

function boxMean(
  ii: Float64Array,
  w: number,
  h: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): number {
  const X0 = Math.max(0, Math.min(w, Math.round(x0)));
  const X1 = Math.min(w, Math.round(x1));
  const Y0 = Math.max(0, Math.min(h, Math.round(y0)));
  const Y1 = Math.min(h, Math.round(y1));
  const s = w + 1;
  return (
    (ii[Y1 * s + X1]! -
      ii[Y0 * s + X1]! -
      ii[Y1 * s + X0]! +
      ii[Y0 * s + X0]!) /
    ((X1 - X0) * (Y1 - Y0))
  );
}

/** Area average when shrinking, bilinear when enlarging, to the card width. */
function canonical(r: Raster): { px: Float32Array; w: number; h: number } {
  const src = luma(r);
  const w = CARD_W;
  const h = Math.round((CARD_W * r.h) / r.w);
  if (r.w === w) return { px: src, w, h };
  const px = new Float32Array(w * h);
  const sx = r.w / w;
  const sy = r.h / h;
  const ii = integral(src, r.w, r.h);
  // Stryker disable next-line EqualityOperator: r.w === w returned above, so sx is never exactly 1
  const shrinking = sx >= 1;
  // Stryker disable next-line EqualityOperator: the extra pass only writes past the end of the typed array
  for (let y = 0; y < h; y++) {
    // Stryker disable next-line EqualityOperator: the extra pass only writes past the end of the typed array
    for (let x = 0; x < w; x++) {
      if (shrinking) {
        px[y * w + x] = boxMean(
          ii,
          r.w,
          r.h,
          x * sx,
          y * sy,
          (x + 1) * sx,
          (y + 1) * sy,
        );
        continue;
      }
      const fx = Math.min(r.w - 1.001, Math.max(0, (x + 0.5) * sx - 0.5));
      const fy = Math.min(r.h - 1.001, Math.max(0, (y + 0.5) * sy - 0.5));
      const xi = Math.floor(fx);
      const yi = Math.floor(fy);
      const ax = fx - xi;
      const ay = fy - yi;
      const o = yi * r.w + xi;
      px[y * w + x] =
        src[o]! * (1 - ax) * (1 - ay) +
        src[o + 1]! * ax * (1 - ay) +
        src[o + r.w]! * (1 - ax) * ay +
        src[o + r.w + 1]! * ax * ay;
    }
  }
  return { px, w, h };
}

const overlapsQr = (i: number, j: number, gx: number, gy: number, qr: Rect) =>
  (i + 1) / gx > qr.x &&
  i / gx < qr.x + qr.w &&
  (j + 1) / gy > qr.y &&
  j / gy < qr.y + qr.h;

/** Bytes of the fingerprint of a `w` × `h` card with the QR square excluded. */
export function fingerprintBytes(w: number, h: number, qr: Rect): number {
  const { gx, gy } = gridFor(w, h);
  let kept = 0;
  for (let j = 0; j < gy; j++)
    for (let i = 0; i < gx; i++) if (!overlapsQr(i, j, gx, gy, qr)) kept++;
  return (kept * BITS_PER_CELL + 7) >> 3;
}

/** Per kept cell: [mean - median of cell means, left-right, top-bottom]. */
function features(r: Raster, qr: Rect): Float32Array {
  const { px, w, h } = canonical(r);
  const { gx, gy } = gridFor(r.w, r.h);
  const ii = integral(px, w, h);
  const cw = w / gx;
  const ch = h / gy;

  const raw: { mean: number; lr: number; tb: number }[] = [];
  for (let j = 0; j < gy; j++) {
    for (let i = 0; i < gx; i++) {
      if (overlapsQr(i, j, gx, gy, qr)) continue;
      let sum = 0;
      let left = 0;
      let top = 0;
      for (let v = 0; v < SUB; v++) {
        for (let u = 0; u < SUB; u++) {
          const m = boxMean(
            ii,
            w,
            h,
            i * cw + (u * cw) / SUB,
            j * ch + (v * ch) / SUB,
            i * cw + ((u + 1) * cw) / SUB,
            j * ch + ((v + 1) * ch) / SUB,
          );
          sum += m;
          if (u < SUB / 2) left += m;
          if (v < SUB / 2) top += m;
        }
      }
      const half = (SUB * SUB) / 2;
      raw.push({
        mean: sum / (SUB * SUB),
        lr: (2 * left - sum) / half,
        tb: (2 * top - sum) / half,
      });
    }
  }
  const median = raw.map((c) => c.mean).sort((a, b) => a - b)[raw.length >> 1]!;
  const out = new Float32Array(raw.length * BITS_PER_CELL);
  raw.forEach((c, n) => {
    out[n * BITS_PER_CELL] = c.mean - median;
    out[n * BITS_PER_CELL + 1] = c.lr;
    out[n * BITS_PER_CELL + 2] = c.tb;
  });
  return out;
}

export function fingerprint(r: Raster, qr: Rect): Uint8Array {
  const f = features(r, qr);
  const out = new Uint8Array((f.length + 7) >> 3);
  // Stryker disable next-line EqualityOperator: f[f.length] is undefined, which is never above zero
  for (let i = 0; i < f.length; i++) {
    if (f[i]! > 0) out[i >> 3]! |= 1 << (i & 7);
  }
  return out;
}

/** Counts cells with at least one sign bit that flipped beyond the dead zone. */
export function compareFingerprint(
  stored: Uint8Array,
  r: Raster,
  qr: Rect,
): { mismatches: number } {
  const f = features(r, qr);
  if (stored.length !== (f.length + 7) >> 3) {
    throw new RangeError('fingerprint does not fit the raster grid');
  }
  let mismatches = 0;
  // Stryker disable next-line EqualityOperator,ArithmeticOperator: a cell past the end reads undefined, which is never beyond the dead zone
  for (let c = 0; c < f.length / BITS_PER_CELL; c++) {
    for (let k = 0; k < BITS_PER_CELL; k++) {
      const i = c * BITS_PER_CELL + k;
      const v = f[i]!;
      const bit = (stored[i >> 3]! >> (i & 7)) & 1;
      if (bit ? v < -DEAD_ZONE : v > DEAD_ZONE) {
        mismatches++;
        break;
      }
    }
  }
  return { mismatches };
}
