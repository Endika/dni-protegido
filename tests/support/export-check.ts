import {
  DEFAULT_QR,
  qrRect,
  type QrOptions,
} from '../../src/application/export-layout';
import type { Raster } from '../../src/domain/image/pixels';

/**
 * Card-relative window [x0, y0, x1, y1] measured on the published specimen,
 * optionally with the highest luma that counts as printed ink there (110 when
 * left out; faint prints such as the ghost date and the IDESP window need more).
 */
export type Window =
  | readonly [number, number, number, number]
  | readonly [number, number, number, number, number];

export interface ModelZones {
  name: string;
  button: string;
  front: string;
  back: string;
  cover: { front: Record<string, Window>; back: Record<string, Window> };
  keep: { front: Record<string, Window>; back: Record<string, Window> };
  /**
   * How much more an exported side must look like the face than like the face
   * turned upside down: by luma on the front, by printed ink on the back.
   */
  upright: { front: number; back: number };
  /**
   * A window of the back whose print stays uncovered, to tell the way up by when
   * boxes cover nearly all the rest (the ink comparison has nothing left to compare).
   */
  orientWindow?: { back: Window };
}

/** Ink extents of the printed birth date on each specimen: kept in view by default, covered once the person taps the zone. */
const BIRTH = {
  dni4: [0.778, 0.533, 0.947, 0.566],
  dni3: [0.398, 0.624, 0.572, 0.66],
  dnie2: [0.283, 0.479, 0.5, 0.519],
} as const satisfies Record<string, Window>;

/** The same model once the birth date is covered: that window moves from what must show to what must be hidden. */
export function withBirthDateCovered(model: ModelZones): ModelZones {
  const { birthDate, ...keep } = model.keep.front;
  return {
    ...model,
    cover: {
      ...model.cover,
      front: { ...model.cover.front, birthDate: birthDate! },
    },
    keep: { ...model.keep, front: keep },
  };
}

const MRZ: Window = [0.05, 0.66, 0.96, 0.93];

export const MODELS: readonly ModelZones[] = [
  {
    name: 'DNI 4.0',
    button: 'DNI 4.0',
    front: '06001-350756.png',
    back: '06001-350784.png',
    cover: {
      front: {
        can: [0.76, 0.78, 1, 0.915],
        issue: [0.385, 0.612, 0.57, 0.67],
        expiry: [0.575, 0.612, 0.76, 0.67],
        idesp: [0.385, 0.7, 0.55, 0.755],
        signature: [0.43, 0.77, 0.73, 0.905],
        idespWindow: [0.762, 0.168, 0.862, 0.259, 165],
        issueGhost: [0.81, 0.655, 0.955, 0.725, 180],
      },
      back: {
        mrz: MRZ,
        parents: [0.27, 0.49, 0.55, 0.58],
        address: [0.27, 0.06, 0.62, 0.24],
        birthplace: [0.27, 0.34, 0.45, 0.45],
        idespWindow: [0.115, 0.145, 0.245, 0.255],
      },
    },
    keep: {
      front: {
        dniNumber: [0.44, 0.2, 0.73, 0.255],
        names: [0.43, 0.29, 0.6, 0.49],
        birthDate: BIRTH.dni4,
      },
      back: { equipo: [0.02, 0.38, 0.08, 0.57] },
    },
    upright: { front: 0.3, back: 0.15 },
  },
  {
    name: 'DNI 3.0',
    button: 'DNI 3.0',
    front: '05001-226226.png',
    back: '05001-226227.png',
    cover: {
      front: {
        can: [0.76, 0.78, 1, 0.95],
        expiry: [0.56, 0.705, 0.8, 0.78],
        idesp: [0.38, 0.7, 0.56, 0.77],
        signature: [0.44, 0.79, 0.74, 0.96],
        idespWindow: [0.76, 0.163, 0.88, 0.257, 175],
        issueGhost: [0.79, 0.615, 0.915, 0.685],
      },
      back: {
        mrz: MRZ,
        parents: [0.27, 0.49, 0.55, 0.6],
        address: [0.03, 0.05, 0.45, 0.22],
        birthplace: [0.27, 0.33, 0.45, 0.45],
      },
    },
    keep: {
      front: {
        dniNumber: [0.04, 0.88, 0.38, 0.96],
        names: [0.38, 0.25, 0.62, 0.5],
        birthDate: BIRTH.dni3,
      },
      back: { equipo: [0.02, 0.3, 0.08, 0.58] },
    },
    upright: { front: 0.3, back: 0.15 },
  },
  {
    name: 'DNI 2.0',
    button: 'DNI 2.0',
    front: 'dnie2-front.jpg',
    back: 'dnie2-back.jpg',
    cover: {
      front: {
        idesp: [0.28, 0.54, 0.5, 0.6],
        expiry: [0.28, 0.64, 0.5, 0.69],
        signature: [0.33, 0.71, 0.64, 0.95],
        idespWindow: [0.095, 0.69, 0.265, 0.795],
      },
      back: {
        mrz: [0.05, 0.67, 0.96, 0.92],
        parents: [0.03, 0.21, 0.3, 0.29],
        address: [0.03, 0.31, 0.64, 0.57],
        birthplace: [0.03, 0.05, 0.24, 0.2],
      },
    },
    keep: {
      front: {
        names: [0.28, 0.12, 0.5, 0.39],
        birthDate: BIRTH.dnie2,
        dniNumber: [0.02, 0.88, 0.26, 0.97],
      },
      back: { equipo: [0.65, 0.49, 0.86, 0.58] },
    },
    upright: { front: 0.3, back: 0.15 },
    orientWindow: { back: [0.65, 0.49, 0.86, 0.58] },
  },
];

const INK = 110;
/** Around a hidden pixel everything is the dark blue box fill (watermark text only darkens it). */
const AROUND = 2;
const BOX_MAX_LUMA = 100;
const BOX_MIN_BLUE = 15;

const luma = (d: ArrayLike<number>, i: number) =>
  0.299 * d[i]! + 0.587 * d[i + 1]! + 0.114 * d[i + 2]!;

/** A pixel of the exported RGB image lies under a box: its neighbourhood is dark and blue. */
function underBox(rgb: Buffer, w: number, h: number, x: number, y: number) {
  let brightest = 0;
  let blue = 0;
  let n = 0;
  for (let j = Math.max(0, y - AROUND); j <= Math.min(h - 1, y + AROUND); j++) {
    for (
      let i = Math.max(0, x - AROUND);
      i <= Math.min(w - 1, x + AROUND);
      i++
    ) {
      const o = (j * w + i) * 3;
      brightest = Math.max(brightest, luma(rgb, o));
      blue += rgb[o + 2]! - rgb[o]!;
      n++;
    }
  }
  return brightest < BOX_MAX_LUMA && blue / n >= BOX_MIN_BLUE;
}

/**
 * Share of the printed ink inside `window` of the face that the exported card
 * (RGB, `top` rows down the stacked image) shows under a box.
 */
export function coveredShare(
  face: Raster,
  rgb: Buffer,
  size: { w: number; h: number },
  top: number,
  window: Window,
  qr: QrOptions = DEFAULT_QR,
): number {
  /** Where the seal's QR was stamped on this face: whatever is under it is hidden too. */
  const seal = qr.enabled ? qrRect(face.w, face.h, qr.corner) : undefined;
  const [x0, y0, x1, y1, ink = INK] = window;
  let printed = 0;
  let hidden = 0;
  for (let y = Math.floor(y0 * face.h); y < y1 * face.h; y++) {
    for (let x = Math.floor(x0 * face.w); x < x1 * face.w; x++) {
      if (luma(face.data, (y * face.w + x) * 4) >= ink) continue;
      printed++;
      if (
        seal &&
        x / face.w >= seal.x &&
        x / face.w < seal.x + seal.w &&
        y / face.h >= seal.y &&
        y / face.h < seal.y + seal.h
      )
        hidden++;
      else if (underBox(rgb, size.w, size.h, x, top + y)) hidden++;
    }
  }
  return printed === 0 ? 0 : hidden / printed;
}

const BLOCK = 24;

/**
 * How much an exported side looks like the face it was made from: the
 * correlation, -1..1, of their luma in 24 px blocks, leaving out the blocks a
 * box covers. A card turned the wrong way, or framed off its edges, scores
 * low even when the boxes happen to sit where the zones are.
 */
export function likeness(
  face: Raster,
  rgb: Buffer,
  size: { w: number; h: number },
  top: number,
): number {
  const a: number[] = [];
  const b: number[] = [];
  for (let by = 0; by + BLOCK <= face.h; by += BLOCK) {
    for (let bx = 0; bx + BLOCK <= face.w; bx += BLOCK) {
      let [sa, sb, blue] = [0, 0, 0];
      for (let y = by; y < by + BLOCK; y++) {
        for (let x = bx; x < bx + BLOCK; x++) {
          const o = ((top + y) * size.w + x) * 3;
          sa += luma(face.data, (y * face.w + x) * 4);
          sb += luma(rgb, o);
          blue += rgb[o + 2]! - rgb[o]!;
        }
      }
      const n = BLOCK * BLOCK;
      if (sb / n < BOX_MAX_LUMA && blue / n >= BOX_MIN_BLUE) continue;
      a.push(sa / n);
      b.push(sb / n);
    }
  }
  const mean = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length;
  const [ma, mb] = [mean(a), mean(b)];
  let [cov, va, vb] = [0, 0, 0];
  for (let i = 0; i < a.length; i++) {
    cov += (a[i]! - ma) * (b[i]! - mb);
    va += (a[i]! - ma) ** 2;
    vb += (b[i]! - mb) ** 2;
  }
  return va === 0 || vb === 0 ? 0 : cov / Math.sqrt(va * vb);
}

/** Printed ink: darker than 110 and clearly darker than the block around it, so uneven light and the grey watermark are not ink. */
const INK_BELOW_BLOCK = 50;

/**
 * The same comparison on where the printed ink is, leaving out every pixel a
 * box covers. A back keeps little uncovered print and much flat ground, which
 * blurs plain luma; its few lines of text tell its way up clearly.
 */
export function inkLikeness(
  face: Raster,
  rgb: Buffer,
  size: { w: number; h: number },
  top: number,
): number {
  const a: number[] = [];
  const b: number[] = [];
  const n = BLOCK * BLOCK;
  const fa = new Float32Array(n);
  const fb = new Float32Array(n);
  const open = new Uint8Array(n);
  for (let by = 0; by + BLOCK <= face.h; by += BLOCK) {
    for (let bx = 0; bx + BLOCK <= face.w; bx += BLOCK) {
      let [ma, mb, kept] = [0, 0, 0];
      for (let j = 0; j < n; j++) {
        const x = bx + (j % BLOCK);
        const y = by + Math.floor(j / BLOCK);
        const o = ((top + y) * size.w + x) * 3;
        fa[j] = luma(face.data, (y * face.w + x) * 4);
        fb[j] = luma(rgb, o);
        open[j] =
          fb[j]! < BOX_MAX_LUMA && rgb[o + 2]! - rgb[o]! >= BOX_MIN_BLUE
            ? 0
            : 1;
        if (!open[j]) continue;
        ma += fa[j]!;
        mb += fb[j]!;
        kept++;
      }
      if (kept < n / 2) continue;
      const [ta, tb] = [
        Math.min(INK, ma / kept - INK_BELOW_BLOCK),
        Math.min(INK, mb / kept - INK_BELOW_BLOCK),
      ];
      let [ia, ib] = [0, 0];
      for (let j = 0; j < n; j++) {
        if (!open[j]) continue;
        if (fa[j]! < ta) ia++;
        if (fb[j]! < tb) ib++;
      }
      a.push(ia / kept);
      b.push(ib / kept);
    }
  }
  const mean = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length;
  const [ma, mb] = [mean(a), mean(b)];
  let [cov, va, vb] = [0, 0, 0];
  for (let i = 0; i < a.length; i++) {
    cov += (a[i]! - ma) * (b[i]! - mb);
    va += (a[i]! - ma) ** 2;
    vb += (b[i]! - mb) ** 2;
  }
  return va === 0 || vb === 0 ? 0 : cov / Math.sqrt(va * vb);
}

/**
 * The luma correlation, -1..1, of one window of the export with the same window
 * of the face (cut in 4 px blocks, so JPEG noise does not count): print that
 * stays visible tells the way up even where boxes cover everything else.
 */
export function windowLikeness(
  face: Raster,
  rgb: Buffer,
  size: { w: number; h: number },
  top: number,
  window: Window,
): number {
  const step = 4;
  const [x0, y0, x1, y1] = window;
  const a: number[] = [];
  const b: number[] = [];
  for (let by = Math.floor(y0 * face.h); by + step <= y1 * face.h; by += step)
    for (
      let bx = Math.floor(x0 * face.w);
      bx + step <= x1 * face.w;
      bx += step
    ) {
      let [sa, sb] = [0, 0];
      for (let y = by; y < by + step; y++)
        for (let x = bx; x < bx + step; x++) {
          sa += luma(face.data, (y * face.w + x) * 4);
          sb += luma(rgb, ((top + y) * size.w + x) * 3);
        }
      a.push(sa);
      b.push(sb);
    }
  const mean = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length;
  const [ma, mb] = [mean(a), mean(b)];
  let [cov, va, vb] = [0, 0, 0];
  a.forEach((x, i) => {
    cov += (x - ma) * (b[i]! - mb);
    va += (x - ma) ** 2;
    vb += (b[i]! - mb) ** 2;
  });
  return va === 0 || vb === 0 ? 0 : cov / Math.sqrt(va * vb);
}

export const COVERED = 0.9;
export const VISIBLE = 0.25;

export const upsideDown = (r: Raster): Raster => {
  const data = new Uint8ClampedArray(r.data.length);
  const n = r.w * r.h;
  for (let i = 0; i < n; i++)
    data.set(r.data.subarray(i * 4, i * 4 + 4), (n - 1 - i) * 4);
  return { w: r.w, h: r.h, data };
};

/** Every zone of one face that should be covered and is not, every field that should show and does not, and a face that is not the card upright. */
export function sideProblems(
  model: ModelZones,
  side: 'front' | 'back',
  face: Raster,
  rgb: Buffer,
  size: { w: number; h: number },
  top: number,
  qr: QrOptions = DEFAULT_QR,
): string[] {
  const bad: string[] = [];
  for (const [zone, box] of Object.entries(model.cover[side])) {
    const share = coveredShare(face, rgb, size, top, box, qr);
    if (share < COVERED)
      bad.push(`${side}.${zone} covered ${share.toFixed(2)}`);
  }
  for (const [field, box] of Object.entries(model.keep[side])) {
    const share = coveredShare(face, rgb, size, top, box, qr);
    if (share > VISIBLE)
      bad.push(`${side}.${field} hidden ${share.toFixed(2)}`);
  }
  const window = side === 'back' ? model.orientWindow?.back : undefined;
  const compare = window
    ? (f: Raster, c: Buffer, s: typeof size, t: number) =>
        windowLikeness(f, c, s, t, window)
    : side === 'front'
      ? likeness
      : inkLikeness;
  const alike = compare(face, rgb, size, top);
  const turned = compare(upsideDown(face), rgb, size, top);
  if (alike - turned < model.upright[side])
    bad.push(
      `${side} not the card upright (${alike.toFixed(2)} as is, ${turned.toFixed(2)} upside down)`,
    );
  return bad;
}

/** The same check on both faces stacked in one image. */
export function exportProblems(
  model: ModelZones,
  faces: { front: Raster; back: Raster },
  rgb: Buffer,
  size: { w: number; h: number },
  qr: QrOptions = DEFAULT_QR,
): string[] {
  const tops = { front: 0, back: faces.front.h + 24 };
  return (['front', 'back'] as const).flatMap((side) =>
    sideProblems(model, side, faces[side], rgb, size, tops[side], qr),
  );
}

/** A zone counts as covered only when next to none of its print shows: the windows are the measured ink, so this is a near-zero residual. */
export const PASSPORT_COVERED = 0.99;

export interface PassportZones {
  cover: Record<string, Window>;
  keep: Record<string, Window>;
}

/** Every zone of the passport that should be covered and is not, every field that should show and does not, and a page that is not the page upright. */
export function passportProblems(
  zones: PassportZones,
  face: Raster,
  rgb: Buffer,
  size: { w: number; h: number },
  qr: QrOptions = DEFAULT_QR,
): string[] {
  const bad: string[] = [];
  for (const [zone, box] of Object.entries(zones.cover)) {
    const share = coveredShare(face, rgb, size, 0, box, qr);
    if (share < PASSPORT_COVERED)
      bad.push(`${zone} covered ${share.toFixed(3)}`);
  }
  for (const [field, box] of Object.entries(zones.keep)) {
    const share = coveredShare(face, rgb, size, 0, box, qr);
    if (share > VISIBLE) bad.push(`${field} hidden ${share.toFixed(2)}`);
  }
  const alike = likeness(face, rgb, size, 0);
  const turned = likeness(upsideDown(face), rgb, size, 0);
  if (alike - turned < 0.3)
    bad.push(
      `not the page upright (${alike.toFixed(2)} as is, ${turned.toFixed(2)} upside down)`,
    );
  return bad;
}
