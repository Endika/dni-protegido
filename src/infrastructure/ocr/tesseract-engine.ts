import type { Raster } from '../../domain/image/pixels';
import type { OcrEngine, OcrWord } from '../../domain/ocr/match';
import type { Worker } from 'tesseract.js';
import { putRaster } from '../canvas/put-raster';

const ASSETS = `${import.meta.env.BASE_URL}ocr/`;

const toBlob = (r: Raster): Promise<Blob> => {
  const canvas = new OffscreenCanvas(r.w, r.h);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');
  putRaster(ctx, r);
  return canvas.convertToBlob({ type: 'image/png' });
};

/** Self-hosted Tesseract: worker, core and language data all come from our own origin. */
export class TesseractEngine implements OcrEngine {
  private worker: Promise<Worker> | undefined;

  private load(): Promise<Worker> {
    this.worker ??= import('tesseract.js').then(({ createWorker, OEM }) =>
      createWorker('spa', OEM.LSTM_ONLY, {
        workerPath: `${ASSETS}worker.min.js`,
        corePath: ASSETS,
        langPath: ASSETS,
        workerBlobURL: false,
        gzip: true,
        cacheMethod: 'none',
      }),
    );
    this.worker.catch(() => {
      this.worker = undefined;
    });
    return this.worker;
  }

  async recognize(r: Raster): Promise<readonly OcrWord[]> {
    const worker = await this.load();
    const { data } = await worker.recognize(
      await toBlob(r),
      {},
      { blocks: true },
    );
    return (data.blocks ?? [])
      .flatMap((b) => b.paragraphs)
      .flatMap((p) => p.lines)
      .flatMap((l) => l.words)
      .map(({ text, bbox, confidence }) => ({
        text,
        confidence,
        bbox: {
          x: bbox.x0 / r.w,
          y: bbox.y0 / r.h,
          w: (bbox.x1 - bbox.x0) / r.w,
          h: (bbox.y1 - bbox.y0) / r.h,
        },
      }));
  }

  async dispose(): Promise<void> {
    const pending = this.worker;
    this.worker = undefined;
    const worker = await pending?.catch(() => undefined);
    await worker?.terminate();
  }
}
