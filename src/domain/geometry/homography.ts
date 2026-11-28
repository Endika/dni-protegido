import type { Raster } from '../image/pixels';
import { PASSPORT_ASPECT, type DocKind } from './document';
import type { Quad } from './quad';

export const CARD_W = 1712;
export const CARD_H = 1080;
export const PASSPORT_H = Math.round(CARD_W / PASSPORT_ASPECT);

/** The height of a card of `kind` at working width; no kind is a DNI. */
export const cardHeightOf = (kind?: DocKind): number =>
  kind === 'passport' ? PASSPORT_H : CARD_H;

const rectangle = (w: number, h: number): Quad => [
  { x: 0, y: 0 },
  { x: w - 1, y: 0 },
  { x: w - 1, y: h - 1 },
  { x: 0, y: h - 1 },
];

function solveLinear(a: number[][], b: number[]): number[] {
  const n = b.length;
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(a[r]![col]!) > Math.abs(a[pivot]![col]!)) pivot = r;
    }
    if (Math.abs(a[pivot]![col]!) < 1e-12) throw new Error('degenerate quad');
    [a[col], a[pivot]] = [a[pivot]!, a[col]!];
    [b[col], b[pivot]] = [b[pivot]!, b[col]!];
    for (let r = col + 1; r < n; r++) {
      const f = a[r]![col]! / a[col]![col]!;
      // Stryker disable next-line EqualityOperator: column n only writes a stray property on the row, which nothing reads
      for (let c = col; c < n; c++) a[r]![c] = a[r]![c]! - f * a[col]![c]!;
      b[r] = b[r]! - f * b[col]!;
    }
  }
  // Stryker disable next-line ArrayDeclaration: every slot is written, from the last down, before it is read
  const x = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = b[r]!;
    for (let c = r + 1; c < n; c++) s -= a[r]![c]! * x[c]!;
    x[r] = s / a[r]![r]!;
  }
  return x;
}

/** 3x3 row-major matrix mapping src corners onto dst corners. */
export function solveHomography(src: Quad, dst: Quad): Float64Array {
  const a: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = src[i]!;
    const { x: u, y: v } = dst[i]!;
    a.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);
    a.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }
  return Float64Array.from([...solveLinear(a, b), 1]);
}

export const warpToCard = (src: Raster, q: Quad, kind?: DocKind): Raster =>
  warpToSize(src, q, CARD_W, cardHeightOf(kind));

/** `q` of `src` straightened onto an upright `outW` × `outH` raster. */
export function warpToSize(
  src: Raster,
  q: Quad,
  outW: number,
  outH: number,
): Raster {
  const m = solveHomography(rectangle(outW, outH), q);
  const data = new Uint8ClampedArray(outW * outH * 4);
  const maxX = src.w - 1;
  const maxY = src.h - 1;
  // Stryker disable next-line EqualityOperator: row outH would only write past the end of the typed array, which drops it
  for (let y = 0; y < outH; y++) {
    // Stryker disable next-line EqualityOperator: column outW lands on the next row's first pixel, which is written after it, or past the end
    for (let x = 0; x < outW; x++) {
      const d = m[6]! * x + m[7]! * y + m[8]!;
      const sx = Math.min(
        maxX,
        Math.max(0, (m[0]! * x + m[1]! * y + m[2]!) / d),
      );
      const sy = Math.min(
        maxY,
        Math.max(0, (m[3]! * x + m[4]! * y + m[5]!) / d),
      );
      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const x1 = Math.min(x0 + 1, maxX);
      const y1 = Math.min(y0 + 1, maxY);
      const fx = sx - x0;
      const fy = sy - y0;
      const i00 = (y0 * src.w + x0) * 4;
      const i10 = (y0 * src.w + x1) * 4;
      const i01 = (y1 * src.w + x0) * 4;
      const i11 = (y1 * src.w + x1) * 4;
      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;
      const o = (y * outW + x) * 4;
      // Stryker disable next-line EqualityOperator: channel 4 lands on the next pixel's red, which is written after it, or past the end
      for (let k = 0; k < 4; k++) {
        data[o + k] =
          src.data[i00 + k]! * w00 +
          src.data[i10 + k]! * w10 +
          src.data[i01 + k]! * w01 +
          src.data[i11 + k]! * w11;
      }
    }
  }
  return { w: outW, h: outH, data };
}
