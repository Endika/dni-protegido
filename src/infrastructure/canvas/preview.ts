import { toGray, type Raster } from '../../domain/image/pixels';
import { PREVIEW_W, previewHeight } from '../../domain/image/preview-size';
import { CARD_W } from '../../domain/geometry/homography';
import type { Box } from '../../domain/masking/boxes';
import type { PreviewOptions, PreviewRenderer } from '../../presentation/ports';
import { putRaster } from './put-raster';
import { drawRuns } from './text-rasterizer';

const SCALE = PREVIEW_W / CARD_W;
const SEAL = '#2e3f66';
const SEAL_DEEP = '#1d2a47';
const HATCH_LINE = '#7d8db0';
const EDGE_LIGHT = '#dfe6f3';
const HATCH_TILE = 8;

const canvasOf = (w: number, h: number) => {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas;
};

function rasterCanvas(r: Raster) {
  const canvas = canvasOf(r.w, r.h);
  putRaster(canvas.getContext('2d')!, r);
  return canvas;
}

function makePreviewBase(card: Raster): PreviewBase {
  const PREVIEW_H = previewHeight(card.h);
  const color = canvasOf(PREVIEW_W, PREVIEW_H);
  const ctx = color.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(rasterCanvas(card), 0, 0, PREVIEW_W, PREVIEW_H);
  const small = ctx.getImageData(0, 0, PREVIEW_W, PREVIEW_H);
  const gray = canvasOf(PREVIEW_W, PREVIEW_H);
  const g = toGray({ w: PREVIEW_W, h: PREVIEW_H, data: small.data });
  putRaster(gray.getContext('2d')!, g);
  return { color, gray };
}

interface PreviewBase {
  readonly color: HTMLCanvasElement;
  readonly gray: HTMLCanvasElement;
}

let hatch: CanvasPattern | undefined;

function hatchPattern(ctx: CanvasRenderingContext2D) {
  if (hatch) return hatch;
  const tile = canvasOf(HATCH_TILE, HATCH_TILE);
  const t = tile.getContext('2d')!;
  t.fillStyle = SEAL;
  t.fillRect(0, 0, HATCH_TILE, HATCH_TILE);
  t.strokeStyle = HATCH_LINE;
  t.lineWidth = 1;
  t.beginPath();
  for (const o of [-HATCH_TILE, 0, HATCH_TILE]) {
    t.moveTo(o, HATCH_TILE);
    t.lineTo(o + HATCH_TILE, 0);
  }
  t.stroke();
  hatch = ctx.createPattern(tile, 'repeat')!;
  return hatch;
}

const px = (b: Box, h: number) => ({
  x: b.rect.x * PREVIEW_W,
  y: b.rect.y * h,
  w: b.rect.w * PREVIEW_W,
  h: b.rect.h * h,
});

function drawPreview(
  canvas: HTMLCanvasElement,
  base: PreviewBase,
  o: PreviewOptions,
): void {
  const height = base.color.height;
  canvas.width = PREVIEW_W;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(o.mode === 'bw' ? base.gray : base.color, 0, 0);
  ctx.fillStyle = hatchPattern(ctx);
  for (const b of o.boxes) {
    if (!b.on) continue;
    const { x, y, w, h } = px(b, height);
    ctx.fillRect(x, y, w, h);
  }
  if (o.watermark) {
    ctx.save();
    ctx.scale(SCALE, SCALE);
    drawRuns(ctx, o.watermark.runs, o.watermark.opacity);
    ctx.restore();
  }
  if (o.qr) {
    const { image, rect } = o.qr;
    ctx.drawImage(
      rasterCanvas(image),
      rect.x * PREVIEW_W,
      rect.y * height,
      rect.w * PREVIEW_W,
      rect.h * height,
    );
  }
  for (const b of o.boxes) {
    const { x, y, w, h } = px(b, height);
    if (b.on) {
      ctx.setLineDash([]);
      ctx.lineWidth = 1;
      ctx.strokeStyle = EDGE_LIGHT;
      ctx.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);
      ctx.strokeStyle = SEAL_DEEP;
    } else if (o.showOff) {
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
    } else continue;
    ctx.strokeRect(x, y, w, h);
  }
  ctx.setLineDash([]);
}

export function createPreviewRenderer(): PreviewRenderer {
  const bases = new WeakMap<Raster, PreviewBase>();
  const baseOf = (card: Raster) => {
    let base = bases.get(card);
    if (!base) {
      base = makePreviewBase(card);
      bases.set(card, base);
    }
    return base;
  };
  return {
    draw: (canvas, card, o) => drawPreview(canvas, baseOf(card), o),
    thumb: (canvas, card) =>
      canvas
        .getContext('2d')
        ?.drawImage(baseOf(card).color, 0, 0, canvas.width, canvas.height),
  };
}
