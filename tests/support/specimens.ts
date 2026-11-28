import { existsSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import type { Quad } from '../../src/domain/geometry/quad';
import type { Raster } from '../../src/domain/image/pixels';

/** Published PRADO specimens (synthetic persons); kept outside the repository. */
export const SPECIMEN_DIR = join(
  process.env['HOME'] ?? '',
  'workspace/dni-protegido-notes/specimens',
);

export const SPECIMENS = [
  '06001-350756.png',
  '06001-350784.png',
  '05001-226226.png',
  '05001-226227.png',
  'dnie2-front.jpg',
  'dnie2-back.jpg',
] as const;

export const haveSpecimens = () =>
  SPECIMENS.every((name) => existsSync(join(SPECIMEN_DIR, name)));

export async function loadSpecimen(name: string): Promise<Raster> {
  const { data, info } = await sharp(join(SPECIMEN_DIR, name))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return {
    w: info.width,
    h: info.height,
    data: new Uint8ClampedArray(data),
  };
}

/** The card is whatever is brighter than the black margin. */
export function cardBounds(r: Raster, threshold = 60): Quad {
  let [x0, y0, x1, y1] = [r.w, r.h, 0, 0];
  for (let y = 0; y < r.h; y++) {
    for (let x = 0; x < r.w; x++) {
      const o = (y * r.w + x) * 4;
      const luma =
        0.299 * r.data[o]! + 0.587 * r.data[o + 1]! + 0.114 * r.data[o + 2]!;
      if (luma <= threshold) continue;
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x + 1);
      y1 = Math.max(y1, y + 1);
    }
  }
  return [
    { x: x0, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: x0, y: y1 },
  ];
}

/** The card cut out of its margin and pasted, at `scale`, onto a white page. */
export function onWhitePage(
  specimen: Raster,
  page: { w: number; h: number },
  at: { x: number; y: number },
  scale: number,
  ground: readonly [number, number, number] = [255, 255, 255],
): { raster: Raster; truth: Quad } {
  const [tl, , br] = cardBounds(specimen);
  const [cw, ch] = [br.x - tl.x, br.y - tl.y];
  const [w, h] = [Math.round(cw * scale), Math.round(ch * scale)];
  const data = new Uint8ClampedArray(page.w * page.h * 4).fill(255);
  for (let i = 0; i < page.w * page.h; i++) data.set(ground, i * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const sx = Math.min(specimen.w - 1, tl.x + Math.floor(x / scale));
      const sy = Math.min(specimen.h - 1, tl.y + Math.floor(y / scale));
      const from = (sy * specimen.w + sx) * 4;
      const to = ((at.y + y) * page.w + at.x + x) * 4;
      for (let k = 0; k < 3; k++) data[to + k] = specimen.data[from + k]!;
    }
  }
  return {
    raster: { w: page.w, h: page.h, data },
    truth: [
      { x: at.x, y: at.y },
      { x: at.x + w, y: at.y },
      { x: at.x + w, y: at.y + h },
      { x: at.x, y: at.y + h },
    ],
  };
}

/** The ink (dark pixels) inside a window of the card, as a fraction of the card. */
export function inkBox(
  r: Raster,
  window: readonly [number, number, number, number],
  threshold = 110,
): { x: number; y: number; w: number; h: number } {
  const [bl, bt, br] = cardBounds(r);
  const [cw, ch] = [br.x - bl.x, cardBounds(r)[2].y - bt.y];
  let [x0, y0, x1, y1] = [Infinity, Infinity, 0, 0];
  for (let y = Math.floor(window[1] * ch); y < window[3] * ch; y++) {
    for (let x = Math.floor(window[0] * cw); x < window[2] * cw; x++) {
      const o = ((bt.y + y) * r.w + bl.x + x) * 4;
      const luma =
        0.299 * r.data[o]! + 0.587 * r.data[o + 1]! + 0.114 * r.data[o + 2]!;
      if (luma >= threshold) continue;
      [x0, y0, x1, y1] = [
        Math.min(x0, x),
        Math.min(y0, y),
        Math.max(x1, x + 1),
        Math.max(y1, y + 1),
      ];
    }
  }
  return { x: x0 / cw, y: y0 / ch, w: (x1 - x0) / cw, h: (y1 - y0) / ch };
}

/** The specimen's card, cut out of its margin and resized to the working card size. */
export async function cardFace(name: string): Promise<Raster> {
  const specimen = await loadSpecimen(name);
  const [tl, , br] = cardBounds(specimen);
  const { data, info } = await sharp(join(SPECIMEN_DIR, name))
    .extract({ left: tl.x, top: tl.y, width: br.x - tl.x, height: br.y - tl.y })
    .resize(1712, 1080, { fit: 'fill' })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { w: info.width, h: info.height, data: new Uint8ClampedArray(data) };
}
