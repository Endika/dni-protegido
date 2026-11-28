import type { ImageLoader } from '../../presentation/ports';
import type { Raster } from '../../domain/image/pixels';
import { fitLongSide } from '../../domain/image/fit';

const MAX_LONG_SIDE = 3000;

export async function loadImage(
  file: File,
): Promise<Raster | { error: 'unreadable' }> {
  try {
    const bitmap = await createImageBitmap(file, {
      imageOrientation: 'from-image',
    });
    const { w, h } = fitLongSide(bitmap.width, bitmap.height, MAX_LONG_SIDE);
    const canvas = new OffscreenCanvas(w, h);
    const ctx = canvas.getContext('2d');
    if (!ctx) return { error: 'unreadable' };
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, w, h);
    bitmap.close();
    return { w, h, data: ctx.getImageData(0, 0, w, h).data };
  } catch {
    return { error: 'unreadable' };
  }
}

export const createImageLoader = (): ImageLoader => ({ load: loadImage });
