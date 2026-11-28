import { afterEach, describe, expect, it, vi } from 'vitest';
import { detectCards } from '../../domain/geometry/detect-card';
import { renderScene } from '../../../tests/support/scenes';

/** A worker that fails as soon as it is asked anything, as a broken or blocked script would. */
class BrokenWorker {
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  postMessage() {
    queueMicrotask(() => this.onerror?.());
  }
}

/** A worker that cannot even be created. */
class RefusedWorker {
  constructor() {
    throw new Error('blocked');
  }
}

const photo = renderScene({
  w: 800,
  h: 600,
  background: 'black',
  seed: 5,
  cards: [
    {
      seed: 2,
      tint: 'none',
      share: 0.4,
      rotation: 5,
      perspective: [0, 0],
      at: [0.5, 0.5],
    },
  ],
}).raster;

describe('createCardDetector', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('runs the detection here when the worker fails', async () => {
    vi.stubGlobal('Worker', BrokenWorker);
    const { createCardDetector } = await import('./detect-off-thread');
    const found = await createCardDetector().detect(photo, 'dni');
    expect(found).toHaveLength(1);
    expect(found).toEqual(detectCards(photo));
  });

  it('runs the detection here when the worker cannot start', async () => {
    vi.stubGlobal('Worker', RefusedWorker);
    const { createCardDetector } = await import('./detect-off-thread');
    expect(await createCardDetector().detect(photo, 'dni')).toHaveLength(1);
  });
});
