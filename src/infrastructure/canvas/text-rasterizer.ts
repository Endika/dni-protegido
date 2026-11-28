import type { Raster } from '../../domain/image/pixels';
import { putRaster } from './put-raster';

import {
  LINE_HEIGHT,
  MIN_OPACITY,
  type GlyphRun,
} from '../../domain/watermark/layout';

const FONT = `600 ${Math.round(LINE_HEIGHT * 0.9)}px system-ui, sans-serif`;

export function drawRuns(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  runs: readonly GlyphRun[],
  opacity: number,
): void {
  ctx.font = FONT;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#111';
  const base = Math.max(MIN_OPACITY, opacity);
  for (const run of runs) {
    ctx.save();
    ctx.translate(run.x, run.y);
    ctx.rotate((run.angleDeg * Math.PI) / 180);
    ctx.scale(run.scale, run.scale);
    ctx.globalAlpha = Math.min(
      1,
      Math.max(MIN_OPACITY, base * (1 + run.opacityJitter)),
    );
    ctx.fillText(run.text, 0, 0);
    ctx.restore();
  }
}

export function rasterizeText(
  r: Raster,
  runs: readonly GlyphRun[],
  opacity: number,
): Raster {
  const canvas = new OffscreenCanvas(r.w, r.h);
  const ctx = canvas.getContext('2d')!;
  putRaster(ctx, r);
  drawRuns(ctx, runs, opacity);
  const out = ctx.getImageData(0, 0, r.w, r.h);
  return { w: r.w, h: r.h, data: out.data };
}
