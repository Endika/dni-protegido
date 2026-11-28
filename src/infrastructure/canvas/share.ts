import type { Raster } from '../../domain/image/pixels';
import { putRaster } from './put-raster';

import { setJfifDensity } from '../../domain/export/jfif-density';

export const JPEG_QUALITY = 0.85;
export const PRINT_DPI = 508;
const DOWNLOAD_GAP_MS = 400;
const urls = new Set<string>();

export function releaseDownloads(): void {
  for (const url of urls) URL.revokeObjectURL(url);
  urls.clear();
}

const toBlob = (canvas: HTMLCanvasElement, quality: number) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('JPEG encoding failed'))),
      'image/jpeg',
      quality,
    ),
  );

/** JPEG at the fixed quality, with a print density. */
export async function encodeJpeg(r: Raster): Promise<Uint8Array> {
  const canvas = document.createElement('canvas');
  canvas.width = r.w;
  canvas.height = r.h;
  putRaster(canvas.getContext('2d')!, r);
  const blob = await toBlob(canvas, JPEG_QUALITY);
  return setJfifDensity(new Uint8Array(await blob.arrayBuffer()), PRINT_DPI);
}

export const toFile = (bytes: Uint8Array, name: string) =>
  new File([bytes as BlobPart], name, { type: 'image/jpeg' });

export type ShareOutcome = 'shared' | 'saved' | 'cancelled';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function download(files: readonly File[]) {
  for (const [i, file] of files.entries()) {
    if (i > 0) await sleep(DOWNLOAD_GAP_MS);
    const url = URL.createObjectURL(file);
    urls.add(url);
    const link = document.createElement('a');
    link.href = url;
    link.download = file.name;
    document.body.append(link);
    link.click();
    link.remove();
  }
}

export const canShareFiles = (files: readonly File[]): boolean =>
  typeof navigator.canShare === 'function' &&
  typeof navigator.share === 'function' &&
  navigator.canShare({ files: [...files] });

export async function shareFiles(
  files: readonly File[],
): Promise<ShareOutcome> {
  if (canShareFiles(files)) {
    try {
      await navigator.share({ files: [...files] });
      return 'shared';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') {
        return 'cancelled';
      }
    }
  }
  await download(files);
  return 'saved';
}
