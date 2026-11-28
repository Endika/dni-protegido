import { detectCards, type Detection } from '../../domain/geometry/detect-card';
import type { DocKind } from '../../domain/geometry/document';
import type { Raster } from '../../domain/image/pixels';
import type { CardDetector } from '../../presentation/ports';
import type { DetectReply, DetectRequest } from './detect-worker';

interface Pending {
  raster: Raster;
  kind: DocKind;
  done: (found: readonly Detection[]) => void;
}

/**
 * Finds the cards without freezing the page. Without worker support, or when
 * the worker fails, the same detection runs here, after the caller has had
 * the chance to paint.
 */
export function createCardDetector(): CardDetector {
  let worker: Worker | undefined;
  let next = 0;
  const waiting = new Map<number, Pending>();

  const spawn = (): Worker => {
    const w = new Worker(new URL('./detect-worker.ts', import.meta.url), {
      type: 'module',
    });
    w.onmessage = ({ data }: MessageEvent<DetectReply>) => {
      waiting.get(data.id)?.done(data.found);
      waiting.delete(data.id);
    };
    w.onerror = () => {
      worker = undefined;
      const pending = [...waiting.values()];
      waiting.clear();
      for (const { raster, kind, done } of pending)
        done(detectCards(raster, kind));
    };
    return w;
  };

  return {
    detect(raster, kind = 'dni') {
      if (typeof Worker === 'undefined')
        return Promise.resolve(detectCards(raster, kind));
      const id = next++;
      return new Promise((done) => {
        try {
          worker ??= spawn();
          waiting.set(id, { raster, kind, done });
          const request: DetectRequest = { id, raster, kind };
          worker.postMessage(request);
        } catch {
          waiting.delete(id);
          done(detectCards(raster, kind));
        }
      });
    },
  };
}
