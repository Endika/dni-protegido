import { CARD_H, CARD_W, cardHeightOf } from '../domain/geometry/homography';
import type { Raster } from '../domain/image/pixels';
import type { Rect } from '../domain/masking/boxes';
import { fingerprintBytes } from '../domain/seal/fingerprint';
import type { DocKind } from '../domain/geometry/document';
import type { SealCorner, SealPart } from '../domain/seal/placement';

export const BOX_FILL: [number, number, number] = [29, 42, 71];
export const COMBINED_GAP = 24;
export const COMBINED_H = 2 * CARD_H + COMBINED_GAP;

const QR_MARGIN = Math.round(0.02 * CARD_H);

export interface QrOptions {
  enabled: boolean;
  corner: SealCorner;
}

export const DEFAULT_QR: QrOptions = {
  enabled: true,
  corner: 'br',
};

export const QR_CORNERS: readonly SealCorner[] = ['tl', 'tr', 'bl', 'br'];

export const QR_SIDE = Math.round(0.22 * CARD_H);

/** Region height in working pixels (CARD_W wide) for a region of `w` × `h` of any scale. */
const workingHeight = (w: number, h: number) => (h * CARD_W) / w;

/** Top-left of the QR in a region of working height `regionH`, relative to the region. */
export function qrOrigin(
  regionH: number,
  corner: SealCorner,
): { x: number; y: number } {
  const side = QR_SIDE;
  return {
    x: corner.endsWith('l') ? QR_MARGIN : CARD_W - QR_MARGIN - side,
    y: corner.startsWith('t') ? QR_MARGIN : regionH - QR_MARGIN - side,
  };
}

/** Where the QR sits inside a card region of `w` × `h`, normalized to that region. */
export function qrRect(w: number, h: number, corner: SealCorner): Rect {
  const wh = workingHeight(w, h);
  const side = QR_SIDE;
  const o = qrOrigin(wh, corner);
  return { x: o.x / CARD_W, y: o.y / wh, w: side / CARD_W, h: side / wh };
}

export interface Region {
  readonly y: number;
  readonly h: number;
}

const COMBINED_ASPECT = COMBINED_H / CARD_W;
const SINGLE_ASPECT = CARD_H / CARD_W;

/** Card regions of an exported image, in its own pixels. */
export function regionsOf(w: number, h: number): readonly Region[] {
  const aspect = h / w;
  const isCombined =
    Math.abs(aspect - COMBINED_ASPECT) < Math.abs(aspect - SINGLE_ASPECT);
  if (!isCombined) return [{ y: 0, h }];
  const scale = w / CARD_W;
  const rh = Math.round(CARD_H * scale);
  return [
    { y: 0, h: rh },
    { y: Math.round((CARD_H + COMBINED_GAP) * scale), h: rh },
  ];
}

/** The part of the combined image that region `index` of `count` is. */
export const partOf = (index: number, count: number): SealPart =>
  count === 1 ? 'single' : index === 0 ? 'top' : 'bottom';

export function cropRows(r: Raster, y: number, h: number): Raster {
  const stride = r.w * 4;
  const rows = Math.max(0, Math.min(h, r.h - y));
  return {
    w: r.w,
    h: rows,
    data: r.data.slice(y * stride, (y + rows) * stride),
  };
}

export function pasteAt(
  dst: Raster,
  src: Raster,
  x: number,
  y: number,
): Raster {
  const data = new Uint8ClampedArray(dst.data);
  for (let row = 0; row < src.h; row++) {
    data.set(
      src.data.subarray(row * src.w * 4, (row + 1) * src.w * 4),
      ((y + row) * dst.w + x) * 4,
    );
  }
  return { w: dst.w, h: dst.h, data };
}

export function stackCards(front: Raster, back: Raster): Raster {
  const data = new Uint8ClampedArray(front.w * COMBINED_H * 4).fill(255);
  data.set(front.data, 0);
  data.set(back.data, (front.h + COMBINED_GAP) * front.w * 4);
  return { w: front.w, h: COMBINED_H, data };
}

/** Fingerprint size of a card of this kind; every corner leaves out the same number of cells. */
export const sealFingerprintBytes = (kind?: DocKind): number => {
  const h = cardHeightOf(kind);
  return fingerprintBytes(CARD_W, h, qrRect(CARD_W, h, DEFAULT_QR.corner));
};
