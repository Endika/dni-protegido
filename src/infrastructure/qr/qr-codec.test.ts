import { describe, expect, it } from 'vitest';
import { create } from 'qrcode';
import { createQrCodec } from './qr-codec';

const payload = (n: number) =>
  Uint8Array.from({ length: n }, (_, i) => (i * 37 + 11) % 256);

describe('qr codec', () => {
  it.each([
    [283, 238],
    [64, 200],
    [1, 120],
  ])('round-trips %i bytes at %i px', (bytes, side) => {
    const codec = createQrCodec();
    const raster = codec.draw(payload(bytes), side);
    expect({ w: raster.w, h: raster.h }).toEqual({ w: side, h: side });
    const read = codec.read(raster)!;
    expect(read.bytes).toEqual(payload(bytes));
    expect(read.box.x1 - read.box.x0).toBeGreaterThan(side / 2);
  });

  it.each([
    [283, 238, 12, 3],
    [1, 238, 1, 8],
  ])(
    'keeps 4 light modules on every side for %i bytes at %i px (version %i)',
    (bytes, side, version, px) => {
      const qr = create([{ data: payload(bytes), mode: 'byte' }], {
        errorCorrectionLevel: 'M',
      });
      expect(qr.version).toBe(version);
      const r = createQrCodec().draw(payload(bytes), side);
      const dark = (x: number, y: number) => r.data[(y * r.w + x) * 4] === 0;
      const margins = { top: side, bottom: side, left: side, right: side };
      for (let y = 0; y < side; y++) {
        for (let x = 0; x < side; x++) {
          if (!dark(x, y)) continue;
          margins.top = Math.min(margins.top, y);
          margins.bottom = Math.min(margins.bottom, side - 1 - y);
          margins.left = Math.min(margins.left, x);
          margins.right = Math.min(margins.right, side - 1 - x);
        }
      }
      for (const m of Object.values(margins)) {
        expect(m).toBeGreaterThanOrEqual(4 * px);
      }
    },
  );

  it('refuses a side that would give fewer than 3 px per module', () => {
    expect(() => createQrCodec().draw(payload(283), 196)).toThrow(RangeError);
  });

  it('reads null from a blank raster', () => {
    const blank = {
      w: 50,
      h: 50,
      data: new Uint8ClampedArray(50 * 50 * 4).fill(255),
    };
    expect(createQrCodec().read(blank)).toBeNull();
  });
});
