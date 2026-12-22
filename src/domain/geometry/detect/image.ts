import type { Raster } from '../../image/pixels';
import type { EdgeMap } from './hough';

/** A small RGB working copy; `scale` maps its pixels back to the source. */
export interface Working {
  readonly w: number;
  readonly h: number;
  readonly rgb: Float32Array;
  readonly scale: number;
}

const TARGET_LONG_SIDE = 640;

/** Box-averages the source down by an integer factor to a long side near 640. */
export function downscale(r: Raster): Working {
  const f = Math.max(1, Math.round(Math.max(r.w, r.h) / TARGET_LONG_SIDE));
  const w = Math.floor(r.w / f);
  const h = Math.floor(r.h / f);
  const rgb = new Float32Array(w * h * 3);
  const norm = 1 / (f * f);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sr = 0;
      let sg = 0;
      let sb = 0;
      for (let dy = 0; dy < f; dy++) {
        let i = ((y * f + dy) * r.w + x * f) * 4;
        for (let dx = 0; dx < f; dx++, i += 4) {
          sr += r.data[i]!;
          sg += r.data[i + 1]!;
          sb += r.data[i + 2]!;
        }
      }
      const o = (y * w + x) * 3;
      rgb[o] = sr * norm;
      rgb[o + 1] = sg * norm;
      rgb[o + 2] = sb * norm;
    }
  }
  return { w, h, rgb, scale: f };
}

/** 3x3 box blur with clamped borders. */
export function blur(img: Working): Working {
  const { w, h } = img;
  const out = new Float32Array(img.rgb.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const y0 = Math.max(0, y - 1);
      const y1 = Math.min(h - 1, y + 1);
      const x0 = Math.max(0, x - 1);
      const x1 = Math.min(w - 1, x + 1);
      for (let k = 0; k < 3; k++) {
        let s = 0;
        for (let yy = y0; yy <= y1; yy++)
          for (let xx = x0; xx <= x1; xx++)
            s += img.rgb[(yy * w + xx) * 3 + k]!;
        out[(y * w + x) * 3 + k] = s / ((y1 - y0 + 1) * (x1 - x0 + 1));
      }
    }
  }
  return { ...img, rgb: out };
}

/** Colour Sobel gradient: magnitude over the three channels, and its orientation in [0, π). */
export function edgeMap(img: Working): EdgeMap {
  const { w, h, rgb } = img;
  const mag = new Float32Array(w * h);
  const dir = new Float32Array(w * h);
  const at = (x: number, y: number, k: number) => rgb[(y * w + x) * 3 + k]!;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      let gxx = 0;
      let gyy = 0;
      let gxy = 0;
      for (let k = 0; k < 3; k++) {
        const gx =
          (at(x + 1, y - 1, k) +
            2 * at(x + 1, y, k) +
            at(x + 1, y + 1, k) -
            at(x - 1, y - 1, k) -
            2 * at(x - 1, y, k) -
            at(x - 1, y + 1, k)) /
          4;
        const gy =
          (at(x - 1, y + 1, k) +
            2 * at(x, y + 1, k) +
            at(x + 1, y + 1, k) -
            at(x - 1, y - 1, k) -
            2 * at(x, y - 1, k) -
            at(x + 1, y - 1, k)) /
          4;
        gxx += gx * gx;
        gyy += gy * gy;
        gxy += gx * gy;
      }
      const i = y * w + x;
      mag[i] = Math.sqrt(gxx + gyy);
      const angle = 0.5 * Math.atan2(2 * gxy, gxx - gyy);
      dir[i] = angle < 0 ? angle + Math.PI : angle;
    }
  }
  return { w, h, mag, dir };
}

/** Math.hypot guards against overflows no colour can cause, and takes several times longer. */
export function distance(a: Float32Array, b: Float32Array): number {
  const dr = a[0]! - b[0]!;
  const dg = a[1]! - b[1]!;
  const db = a[2]! - b[2]!;
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

/** Colour at a fractional position, bilinear, clamped to the image. */
export function colourAt(
  img: Working,
  x: number,
  y: number,
  out: Float32Array,
): void {
  const cx = Math.min(img.w - 1, Math.max(0, x));
  const cy = Math.min(img.h - 1, Math.max(0, y));
  const x0 = Math.floor(cx);
  const y0 = Math.floor(cy);
  const x1 = Math.min(img.w - 1, x0 + 1);
  const y1 = Math.min(img.h - 1, y0 + 1);
  const fx = cx - x0;
  const fy = cy - y0;
  const { rgb, w } = img;
  const topLeft = (y0 * w + x0) * 3;
  const topRight = (y0 * w + x1) * 3;
  const bottomLeft = (y1 * w + x0) * 3;
  const bottomRight = (y1 * w + x1) * 3;
  for (let k = 0; k < 3; k++) {
    const a = rgb[topLeft + k]!;
    const b = rgb[topRight + k]!;
    const c = rgb[bottomLeft + k]!;
    const d = rgb[bottomRight + k]!;
    out[k] = (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
  }
}
