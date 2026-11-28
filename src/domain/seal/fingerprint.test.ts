import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { jpeg, resize } from '../../../tests/support/attacks';
import {
  addWatermark,
  makeCard,
  stackSides,
} from '../../../tests/support/synth';
import { CARD_H, CARD_W } from '../geometry/homography';
import { mulberry32 } from '../random/mulberry32';
import { toGray, type Raster } from '../image/pixels';
import type { Rect } from '../masking/boxes';
import {
  compareFingerprint,
  fingerprint,
  fingerprintBytes,
  gridFor,
} from './fingerprint';

const qrFor = (h: number, w = CARD_W): Rect => {
  const side = Math.round(0.22 * CARD_H);
  return { x: 1 - side / w, y: 1 - side / h, w: side / w, h: side / h };
};

const cards: [string, Raster][] = [1, 2, 3].flatMap((n) => [
  [`gray card ${n}`, toGray(addWatermark(makeCard(n), n))] as [string, Raster],
  [`colour card ${n}`, addWatermark(makeCard(n + 3), n + 3)] as [
    string,
    Raster,
  ],
]);
const combined = addWatermark(stackSides(makeCard(7), makeCard(8)), 7);

const blackBox = (r: Raster, frac: number, cx: number, cy: number): Raster => {
  const side = Math.sqrt(frac * r.w * r.h);
  const x0 = Math.round(cx * r.w - side / 2);
  const y0 = Math.round(cy * r.h - side / 2);
  const data = new Uint8ClampedArray(r.data);
  for (let y = y0; y < y0 + side; y++)
    for (let x = x0; x < x0 + side; x++)
      data.set([0, 0, 0, 255], (y * r.w + x) * 4);
  return { w: r.w, h: r.h, data };
};

const gray = (w: number, h: number, at: (x: number, y: number) => number) => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const v = at(i % w, (i / w) | 0);
    data.set([v, v, v, 255], i * 4);
  }
  return { w, h, data } satisfies Raster;
};

const noisy = (w: number, h: number) => {
  const rand = mulberry32(w * 31 + h);
  return gray(w, h, (x, y) =>
    x < w / 3 && y < h / 3 ? 100 : ((x * 3 + y * 5) % 200) + rand() * 55,
  );
};

const inCell = (x: number, y: number, i: number, j: number) =>
  Math.abs(x - ((i + 0.5) * CARD_W) / 24) < 43 &&
  Math.abs(y - ((j + 0.5) * CARD_H) / 15) < 43;
const blocks = () =>
  gray(CARD_W, CARD_H, (x, y) =>
    inCell(x, y, 5, 5) ? 102 : inCell(x, y, 12, 8) ? 98 : 100,
  );
const ramp = () => gray(CARD_W, CARD_H, (x) => 60 + Math.floor(x / 9));

const digest = (bytes: Uint8Array) =>
  createHash('sha256').update(bytes).digest('hex').slice(0, 12);

describe('gridFor', () => {
  it.each([
    [CARD_W, CARD_H, 24, 15],
    [CARD_W, 2184, 24, 30],
  ])('%i x %i gives %i x %i', (w, h, gx, gy) => {
    expect(gridFor(w, h)).toEqual({ gx, gy });
  });
});

const flipKind = (fp: Uint8Array, k: number, cells?: readonly number[]) => {
  const out = fp.slice();
  const n = (fp.length * 8) / 3;
  for (const c of cells ?? Array.from({ length: Math.floor(n) }, (_, i) => i)) {
    const i = c * 3 + k;
    out[i >> 3]! ^= 1 << (i & 7);
  }
  return out;
};

describe('fingerprint bits', () => {
  it('are pinned for every way a raster is sampled to the card width', () => {
    const edge = gray(1284, 810, (x) => (x === 0 ? 200 : 100));
    const rasters = {
      '1712x1080': noisy(CARD_W, CARD_H),
      '1284x810': noisy(1284, 810),
      '3424x2160': noisy(3424, 2160),
      '1713x800': noisy(1713, 800),
      '1711x800': noisy(1711, 800),
      'bright left edge': edge,
      'flat blocks': blocks(),
    };
    expect(
      Object.fromEntries(
        Object.entries(rasters).map(([name, r]) => [
          name,
          digest(fingerprint(r, qrFor(r.h))),
        ]),
      ),
    ).toEqual({
      '1712x1080': 'a4baf57419bb',
      '1284x810': 'a47b1d7717d4',
      '3424x2160': '4649fa852753',
      '1713x800': '3596c61444c5',
      '1711x800': 'be2cc2d3a8e1',
      'bright left edge': '8a39370765c5',
      'flat blocks': 'f4d4a6ec5aaa',
    });
  });

  it('counts a cell when a flipped bit is beyond the dead zone, not at it', () => {
    const qr = qrFor(CARD_H);
    const slope = ramp();
    const fp = fingerprint(slope, qr);
    expect(
      [0, 1, 2].map(
        (k) => compareFingerprint(flipKind(fp, k), slope, qr).mismatches,
      ),
    ).toEqual([329, 344, 0]);

    const flat = blocks();
    expect(
      compareFingerprint(
        flipKind(fingerprint(flat, qr), 0, [5 * 24 + 5, 8 * 24 + 12]),
        flat,
        qr,
      ),
    ).toEqual({ mismatches: 0 });
  });
});

describe('fingerprint size', () => {
  const grid = gray(CARD_W, 1152, () => 0);
  it.each([
    ['single card', cards[0]![1], qrFor(CARD_H), 129],
    ['combined', combined, qrFor(combined.h), 264],
    [
      'a QR on the cell edges',
      grid,
      { x: 0.25, y: 0.25, w: 0.25, h: 0.25 },
      135,
    ],
  ])('%s excludes the QR cells', (_name, r, qr, bytes) => {
    expect(fingerprint(r, qr).length).toBe(bytes);
    expect(fingerprintBytes(r.w, r.h, qr)).toBe(bytes);
  });
});

describe.each([...cards, ['combined', combined] as [string, Raster]])(
  'fingerprint of %s',
  (_name, base) => {
    const qr = qrFor(base.h);
    const fp = fingerprint(base, qr);

    it('matches itself exactly', () => {
      expect(compareFingerprint(fp, base, qr)).toEqual({ mismatches: 0 });
    });

    it('survives JPEG q70 and a 75 % resize', async () => {
      const w = Math.round(base.w * 0.75);
      const h = Math.round(base.h * 0.75);
      const attacked = await jpeg(await resize(base, w, h), 70);
      expect(compareFingerprint(fp, attacked, qr)).toEqual({ mismatches: 0 });
    });

    it('flags a black box over 2 % of the area', () => {
      const tampered = blackBox(base, 0.02, 0.3, 0.4);
      expect(
        compareFingerprint(fp, tampered, qr).mismatches,
      ).toBeGreaterThanOrEqual(2);
    });

    it('ignores changes under the QR square', () => {
      const tampered = blackBox(base, 0.01, qr.x + qr.w / 2, qr.y + qr.h / 2);
      expect(compareFingerprint(fp, tampered, qr)).toEqual({ mismatches: 0 });
    });
  },
);

describe('compareFingerprint', () => {
  it('throws when the stored fingerprint does not fit the grid', () => {
    const card = cards[0]![1];
    expect(() =>
      compareFingerprint(new Uint8Array(5), card, qrFor(card.h)),
    ).toThrow('fingerprint does not fit the raster grid');
  });
});
