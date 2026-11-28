import type { Raster } from '../../domain/image/pixels';

type Context2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export function putRaster(ctx: Context2D, r: Raster): void {
  ctx.putImageData(
    new ImageData(new Uint8ClampedArray(r.data), r.w, r.h),
    0,
    0,
  );
}
