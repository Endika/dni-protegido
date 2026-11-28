import jsQR from 'jsqr';
import { create } from 'qrcode';
import type { QrCodec } from '../../application/ports';
import type { Raster } from '../../domain/image/pixels';

const MIN_MODULE_PX = 3;
const QUIET_MODULES = 4;
const DARK = 0;
const LIGHT = 255;

export function createQrCodec(): QrCodec {
  return {
    draw(payload, side) {
      const qr = create([{ data: payload, mode: 'byte' }], {
        errorCorrectionLevel: 'M',
      });
      const n = qr.modules.size;
      const px = Math.floor(side / (n + 2 * QUIET_MODULES));
      if (px < MIN_MODULE_PX) throw new RangeError('QR side too small');
      const offset = Math.floor((side - n * px) / 2);
      const data = new Uint8ClampedArray(side * side * 4).fill(LIGHT);
      for (let y = 0; y < side; y++) {
        const my = Math.floor((y - offset) / px);
        if (y < offset || my >= n) continue;
        for (let x = 0; x < side; x++) {
          const mx = Math.floor((x - offset) / px);
          if (x < offset || mx >= n || !qr.modules.get(my, mx)) continue;
          const i = (y * side + x) * 4;
          data[i] = data[i + 1] = data[i + 2] = DARK;
        }
      }
      return { w: side, h: side, data };
    },
    read(r: Raster) {
      const found = jsQR(r.data, r.w, r.h, { inversionAttempts: 'dontInvert' });
      if (!found) return null;
      const {
        topLeftCorner: a,
        topRightCorner: b,
        bottomLeftCorner: c,
        bottomRightCorner: d,
      } = found.location;
      const xs = [a.x, b.x, c.x, d.x];
      const ys = [a.y, b.y, c.y, d.y];
      return {
        bytes: Uint8Array.from(found.binaryData),
        box: {
          x0: Math.min(...xs),
          y0: Math.min(...ys),
          x1: Math.max(...xs),
          y1: Math.max(...ys),
        },
      };
    },
  };
}
