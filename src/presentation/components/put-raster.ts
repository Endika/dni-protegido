import type { Raster } from '../../domain/image/pixels';

export function putRaster(ctx: CanvasRenderingContext2D, r: Raster): void {
  ctx.putImageData(
    new ImageData(new Uint8ClampedArray(r.data), r.w, r.h),
    0,
    0,
  );
}
