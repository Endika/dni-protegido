import sharp, { type Sharp } from 'sharp';
import type { Raster } from '../../src/domain/image/pixels';

const source = (r: Raster) =>
  sharp(Buffer.from(r.data.buffer, r.data.byteOffset, r.data.length), {
    raw: { width: r.w, height: r.h, channels: 4 },
  });

async function toRaster(s: Sharp): Promise<Raster> {
  const { data, info } = await s
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return {
    w: info.width,
    h: info.height,
    data: new Uint8ClampedArray(data.buffer, data.byteOffset, data.length),
  };
}

export async function jpeg(r: Raster, quality: number): Promise<Raster> {
  const encoded = await source(r).removeAlpha().jpeg({ quality }).toBuffer();
  return toRaster(sharp(encoded));
}

export function resize(r: Raster, w: number, h: number): Promise<Raster> {
  return toRaster(source(r).resize(w, h, { fit: 'fill', kernel: 'lanczos3' }));
}

export function crop(
  r: Raster,
  left: number,
  top: number,
  right: number,
  bottom: number,
): Promise<Raster> {
  const l = Math.round(left * r.w);
  const t = Math.round(top * r.h);
  return toRaster(
    source(r).extract({
      left: l,
      top: t,
      width: r.w - l - Math.round(right * r.w),
      height: r.h - t - Math.round(bottom * r.h),
    }),
  );
}
