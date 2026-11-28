import { describe, expect, it } from 'vitest';
import { loadImage } from './load-image';

describe('loadImage', () => {
  it('reports unreadable bytes as an error value', async () => {
    const bytes = new Uint8Array(512).map((_, i) => (i * 37) % 251);
    const file = new File([bytes], 'photo.heic', { type: 'image/heic' });
    expect(await loadImage(file)).toEqual({ error: 'unreadable' });
  });
});
