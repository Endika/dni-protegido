import { describe, expect, it } from 'vitest';
import { crop, jpeg, resize } from '../../tests/support/attacks';
import {
  fakeKeyStore,
  fakeQrCodec,
  fakeRegistry,
  fakeTextRasterizer,
} from '../../tests/support/fakes';
import { makeCard } from '../../tests/support/synth';
import { decodeSeal, encodeSeal } from '../domain/seal/format';
import type { SealPayload } from '../domain/seal/format';
import {
  DEFAULT_QR,
  QR_CORNERS,
  QR_SIDE,
  partOf,
  pasteAt,
  qrOrigin,
  qrRect,
  regionsOf,
  stackCards,
} from './export-layout';
import { checkCopy, sitsIn } from './check-copy';
import { protectCopy, type ProtectInput } from './protect-copy';
import type { Raster } from '../domain/image/pixels';

const keys = fakeKeyStore();
const deps = {
  keys,
  registry: fakeRegistry(),
  qr: fakeQrCodec(),
  rand: (n: number) => crypto.getRandomValues(new Uint8Array(n)),
  drawText: fakeTextRasterizer,
};

const baseInput = (seed: number): ProtectInput => ({
  front: makeCard(seed),
  back: makeCard(seed + 1),
  boxes: { front: [], back: [] },
  fields: {
    purpose: 'banco',
    recipient: 'Caja Norte',
    date: new Date(2026, 10, 26, 12),
  },
  mode: 'bw',
  opacity: 0.35,
  share: { sides: 'front', combined: false },
  qr: DEFAULT_QR,
});

const protectedWithCode = async () => {
  const out = await protectCopy(baseInput(21), deps);
  return { code: out.code, img: out.images[0]! };
};
const protectedCard = async () => (await protectedWithCode()).img;

// Each case scans full-size images for the QR; under CI coverage one alone can pass 30 s.
describe('checkCopy robustness', { timeout: 120_000 }, () => {
  it('a plain photo has no seal and no code', async () => {
    expect(await checkCopy(makeCard(30), deps)).toEqual({
      verdict: 'no-seal',
      code: null,
      entry: null,
    });
  });

  it('survives JPEG 85', async () => {
    const img = await protectedCard();
    expect((await checkCopy(await jpeg(img, 85), deps)).verdict).toBe(
      'intact-yours',
    );
  });

  it('survives a 75 % resize', async () => {
    const img = await protectedCard();
    const small = await resize(img, 1284, 810);
    expect((await checkCopy(small, deps)).verdict).toBe('intact-yours');
  });

  it('a crop that cuts the seal degrades to a hidden-code lookup', async () => {
    const { code, img } = await protectedWithCode();
    for (const bottom of [0.1, 0.3]) {
      const res = await checkCopy(await crop(img, 0, 0, 0, bottom), deps);
      expect(res.verdict).toBe('no-seal');
      expect(res.code).toBe(code);
      expect(res.entry?.code).toBe(code);
    }
  });

  describe('combined images', () => {
    const combinedWithCode = async (seed = 40) => {
      const out = await protectCopy(
        { ...baseInput(seed), share: { sides: 'both', combined: true } },
        deps,
      );
      return { code: out.code, img: out.images[0]! };
    };
    const combined = async (seed = 40) => (await combinedWithCode(seed)).img;
    const paint = (
      r: Raster,
      x0: number,
      y0: number,
      x1: number,
      y1: number,
      v: number,
    ): Raster => {
      const data = new Uint8ClampedArray(r.data);
      for (let y = y0; y < y1; y++)
        for (let x = x0; x < x1; x++)
          data.set([v, v, v, 255], (y * r.w + x) * 4);
      return { w: r.w, h: r.h, data };
    };

    it('intact when both seals are there', async () => {
      expect((await checkCopy(await combined(), deps)).verdict).toBe(
        'intact-yours',
      );
    });

    it('back QR blanked and back edited is yours-altered', async () => {
      let img = await combined();
      img = paint(img, 1400, 1900, 1712, 2184, 255);
      img = paint(img, 200, 1400, 900, 1700, 0);
      const res = await checkCopy(img, deps);
      expect(res.verdict).toBe('yours-altered');
      expect(res.entry).not.toBeNull();
      const forged = await checkCopy(img, { ...deps, keys: fakeKeyStore() });
      expect(forged.verdict).toBe('invalid-signature');
      expect(forged.entry).toBeNull();
    });

    it('cropped 10 % from the bottom is yours-altered', async () => {
      const res = await checkCopy(
        await crop(await combined(), 0, 0, 0, 0.1),
        deps,
      );
      expect(res.verdict).toBe('yours-altered');
    });

    it('halves of two copies spliced is yours-altered, under the code of the top one', async () => {
      const { code, img: a } = await combinedWithCode(41);
      const b = await combined(42);
      const data = new Uint8ClampedArray(a.data);
      const from = (1080 + 24) * a.w * 4;
      data.set(b.data.subarray(from), from);
      const res = await checkCopy({ w: a.w, h: a.h, data }, deps);
      expect(res.verdict).toBe('yours-altered');
      expect(res.code).toBe(code);
    });
  });

  it('places a code on its square, edges included, and lays squares and regions out as exported', () => {
    const square = { x: 0.25, y: 0.25, w: 0.5, h: 0.5 };
    const region = { w: 100, h: 100, data: new Uint8ClampedArray(0) };
    const around = (cx: number, cy: number) =>
      sitsIn(
        { x0: cx - 1, y0: cy - 1, x1: cx + 1, y1: cy + 1 },
        square,
        region,
      );
    expect(around(50, 50)).toBe(true);
    for (const [cx, cy] of [
      [25, 50],
      [75, 50],
      [50, 25],
      [50, 75],
    ] as const) {
      expect(around(cx, cy)).toBe(true);
    }
    for (const [cx, cy] of [
      [24, 50],
      [76, 50],
      [50, 24],
      [50, 76],
      [10, 10],
      [90, 90],
    ] as const) {
      expect(around(cx, cy)).toBe(false);
    }
    expect(QR_CORNERS).toEqual(['tl', 'tr', 'bl', 'br']);
    expect(DEFAULT_QR).toEqual({ enabled: true, corner: 'br' });
    expect(QR_CORNERS.map((c) => qrOrigin(1080, c))).toEqual([
      { x: 22, y: 22 },
      { x: 1452, y: 22 },
      { x: 22, y: 820 },
      { x: 1452, y: 820 },
    ]);
    expect(qrRect(856, 540, 'tl')).toEqual({
      x: 22 / 1712,
      y: 22 / 1080,
      w: 238 / 1712,
      h: 238 / 1080,
    });
    expect(qrRect(1712, 1205, 'br')).toEqual({
      x: 1452 / 1712,
      y: (1205 - 22 - 238) / 1205,
      w: 238 / 1712,
      h: 238 / 1205,
    });
    expect(regionsOf(1712, 1080)).toEqual([{ y: 0, h: 1080 }]);
    expect(regionsOf(1712, 2184)).toEqual([
      { y: 0, h: 1080 },
      { y: 1104, h: 1080 },
    ]);
    expect(regionsOf(856, 1092)).toEqual([
      { y: 0, h: 540 },
      { y: 552, h: 540 },
    ]);
    expect(regionsOf(1712, 1632)).toEqual([{ y: 0, h: 1632 }]);
    expect(regionsOf(1712, 1633)).toHaveLength(2);
    expect([partOf(0, 1), partOf(0, 2), partOf(1, 2)]).toEqual([
      'single',
      'top',
      'bottom',
    ]);
    const solid = (w: number, h: number, v: number) => ({
      w,
      h,
      data: new Uint8ClampedArray(w * h * 4).fill(v),
    });
    const pasted = pasteAt(solid(4, 4, 0), solid(2, 1, 9), 1, 3);
    const at = (x: number, y: number) => pasted.data[(y * 4 + x) * 4];
    expect([0, 1, 2, 3].map((x) => at(x, 3))).toEqual([0, 9, 9, 0]);
    expect(at(1, 2)).toBe(0);
    const out = stackCards(solid(2, 1080, 10), solid(2, 1080, 20));
    const px = (y: number) => out.data[y * 2 * 4];
    expect([
      out.h,
      px(0),
      px(1079),
      px(1080),
      px(1103),
      px(1104),
      px(2183),
    ]).toEqual([2184, 10, 10, 255, 255, 20, 20]);
  });

  it('a forged signature never shows the registry entry', async () => {
    const other = { ...deps, keys: fakeKeyStore() };
    const { img } = await protectedWithCode();
    const res = await checkCopy(img, other);
    expect(res.verdict).toBe('invalid-signature');
    expect(res.code).not.toBeNull();
    expect(res.entry).toBeNull();
  });

  it('a signed seal that does not fit the copy, or a code where the seal does not say, is an alteration', async () => {
    const { img } = await protectedWithCode();
    const restamped = async (change: (p: SealPayload) => SealPayload) => {
      const img = await protectedCard();
      const { payload } = decodeSeal(deps.qr.read(img)!.bytes)!;
      const signed = encodeSeal(change(payload));
      const bytes = Uint8Array.from([...signed, ...(await keys.sign(signed))]);
      const at = qrOrigin(img.h, payload.placement.corner);
      return pasteAt(img, deps.qr.draw(bytes, QR_SIDE), at.x, at.y);
    };

    const cases: [string, (p: SealPayload) => SealPayload, string][] = [
      ['the same seal', (p) => p, 'intact-yours'],
      ['columns', (p) => ({ ...p, gx: p.gx + 1 }), 'yours-altered'],
      ['rows', (p) => ({ ...p, gy: p.gy + 1 }), 'yours-altered'],
      ['fingerprint', (p) => ({ ...p, fp: p.fp.slice(1) }), 'yours-altered'],
    ];
    for (const [name, change, verdict] of cases) {
      const res = await checkCopy(await restamped(change), deps);
      expect(res.verdict, name).toBe(verdict);
    }
    const real = deps.qr;
    const read = (
      change: (found: NonNullable<ReturnType<typeof real.read>>) => object,
    ) => ({
      ...real,
      read: (r: Raster) => ({ ...real.read(r)!, ...change(real.read(r)!) }),
    });
    const moved = read(({ box }) => ({
      box: { ...box, x0: box.x0 - 800, x1: box.x1 - 800 },
    }));
    const foreign = read(() => ({ bytes: new Uint8Array(3) }));
    expect((await checkCopy(img, { ...deps, qr: moved })).verdict).toBe(
      'yours-altered',
    );
    expect((await checkCopy(img, { ...deps, qr: foreign })).verdict).toBe(
      'no-seal',
    );
  });
});
