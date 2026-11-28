import { describe, expect, it } from 'vitest';
import { jpeg, resize } from '../../tests/support/attacks';
import {
  fakeKeyStore,
  fakeQrCodec,
  fakeRegistry,
  fakeTextRasterizer,
} from '../../tests/support/fakes';
import { makePassportPage } from '../../tests/support/passport';
import { makeCard } from '../../tests/support/synth';
import { decodeSeal } from '../domain/seal/format';
import type { Raster } from '../domain/image/pixels';
import { formatCode } from '../domain/copy-code/code';
import { checkCopy } from './check-copy';
import {
  DEFAULT_QR,
  QR_CORNERS,
  qrOrigin,
  cropRows,
  pasteAt,
  QR_SIDE,
  regionsOf,
  type QrOptions,
} from './export-layout';
import { protectCopy, type ProtectInput } from './protect-copy';

const keys = fakeKeyStore();
const deps = () => ({
  keys,
  registry: fakeRegistry(),
  qr: fakeQrCodec(),
  rand: (n: number) => crypto.getRandomValues(new Uint8Array(n)),
  drawText: fakeTextRasterizer,
});

const input = (qr: QrOptions, over: Partial<ProtectInput> = {}) => ({
  front: makeCard(61),
  back: makeCard(62),
  boxes: { front: [], back: [] },
  fields: {
    purpose: 'banco',
    recipient: 'Caja Norte',
    date: new Date(2026, 10, 26, 12),
  },
  mode: 'bw' as const,
  opacity: 0.35,
  share: { sides: 'front' as const, combined: false },
  qr,
  ...over,
});

describe('QR options', () => {
  for (const corner of QR_CORNERS) {
    it(`${corner} round-trips and survives JPEG 85`, async () => {
      const d = deps();
      const out = await protectCopy(input({ enabled: true, corner }), d);
      const img = out.images[0]!;
      expect((await checkCopy(img, d)).verdict).toBe('intact-yours');
      expect((await checkCopy(await jpeg(img, 85), d)).verdict).toBe(
        'intact-yours',
      );
    });
  }

  it('the QR survives a 75 % resize', async () => {
    const d = deps();
    const out = await protectCopy(input({ enabled: true, corner: 'tl' }), d);
    const small = await resize(out.images[0]!, 1284, 810);
    expect((await checkCopy(small, d)).verdict).toBe('intact-yours');
  });

  it('a combined image seals each side in the chosen corner', async () => {
    const d = deps();
    const out = await protectCopy(
      input(
        { enabled: true, corner: 'tr' },
        { share: { sides: 'both', combined: true } },
      ),
      d,
    );
    expect((await checkCopy(out.images[0]!, d)).verdict).toBe('intact-yours');
  });

  it('a passport page round-trips in every corner', async () => {
    const page = await makePassportPage();
    for (const corner of QR_CORNERS) {
      const d = deps();
      const out = await protectCopy(
        {
          ...input({ enabled: true, corner }),
          front: page,
          back: undefined as never,
          kind: 'passport',
        },
        d,
      );
      expect((await checkCopy(out.images[0]!, d)).verdict).toBe('intact-yours');
    }
  });

  it('QR off leaves the hidden code and registers the copy, with no seal', async () => {
    const d = deps();
    const out = await protectCopy(input({ ...DEFAULT_QR, enabled: false }), d);
    expect(out.sealed).toBe(false);
    const res = await checkCopy(out.images[0]!, d);
    expect(res.verdict).toBe('no-seal');
    expect(formatCode(res.code!)).toBe(formatCode(out.code));
    expect(res.entry?.purpose).toBe('banco');
  });

  it('QR off leaves no QR anywhere on the card', async () => {
    const d = deps();
    const off = await protectCopy(input({ ...DEFAULT_QR, enabled: false }), d);
    expect(d.qr.read(off.images[0]!)).toBeNull();
  });

  it('the default placement still writes a seal in the old format, which checks as intact', async () => {
    const d = deps();
    const out = await protectCopy(input(DEFAULT_QR), d);
    const read = d.qr.read(out.images[0]!)!;
    expect(read.bytes[0]).toBe(1);
    expect(decodeSeal(read.bytes)!.payload.placement).toEqual({
      corner: 'br',
      part: 'single',
    });
    expect((await checkCopy(out.images[0]!, d)).verdict).toBe('intact-yours');
  });
});

const OPPOSITE = { tl: 'tr', tr: 'tl', bl: 'br', br: 'bl' } as const;

/** Moves the QR to the other side and shifts the 4 grid rows it sat in by 4 cells, so the cells line up as if the QR had been stamped at the new square. */
function shiftedBandAttack(img: Raster, o: QrOptions): Raster {
  const side = QR_SIDE;
  const from = qrOrigin(img.h, o.corner);
  const to = qrOrigin(img.h, OPPOSITE[o.corner]);
  const qr = new Uint8ClampedArray(side * side * 4);
  for (let r = 0; r < side; r++)
    qr.set(
      img.data.subarray(
        ((from.y + r) * img.w + from.x) * 4,
        ((from.y + r) * img.w + from.x + side) * 4,
      ),
      r * side * 4,
    );
  const data = new Uint8ClampedArray(img.data);
  for (let r = 0; r < side; r++)
    data.fill(
      128,
      ((from.y + r) * img.w + from.x) * 4,
      ((from.y + r) * img.w + from.x + side) * 4,
    );
  const plain = { ...img, data: new Uint8ClampedArray(data) };
  const shift = 285;
  const top = o.corner.startsWith('t');
  const [y0, y1] = top
    ? [0, Math.round((img.h * 4) / 15)]
    : [Math.round((img.h * 11) / 15), img.h];
  for (let y = y0; y < y1; y++)
    for (let x = 0; x < img.w; x++) {
      const dir = o.corner.endsWith('r') ? 1 : -1;
      const src = (x - dir * shift + img.w) % img.w;
      data.set(
        plain.data.subarray((y * img.w + src) * 4, (y * img.w + src) * 4 + 4),
        (y * img.w + x) * 4,
      );
    }
  for (let r = 0; r < side; r++)
    data.set(
      qr.subarray(r * side * 4, (r + 1) * side * 4),
      ((to.y + r) * img.w + to.x) * 4,
    );
  return { w: img.w, h: img.h, data };
}

describe('a QR moved to another corner', () => {
  for (const corner of QR_CORNERS) {
    it(`${corner}: shifting the band under it is an alteration`, async () => {
      const d = deps();
      const o = { enabled: true, corner };
      const out = await protectCopy(input(o), d);
      const attacked = shiftedBandAttack(out.images[0]!, o);
      expect(d.qr.read(attacked)).not.toBeNull();
      expect((await checkCopy(attacked, d)).verdict).toBe('yours-altered');
    });
  }
});

describe('a seal that claims a non-normal size', () => {
  it('fails the check even when it is correctly signed', async () => {
    const d = deps();
    const o: QrOptions = { enabled: true, corner: 'tl' };
    const img = (await protectCopy(input(o), d)).images[0]!;
    const read = d.qr.read(img)!;
    const signed = read.bytes.slice(0, read.bytes.length - 64);
    signed[1] = signed[1]! | 2;
    const sig = await d.keys.sign(signed);
    const forged = Uint8Array.from([...signed, ...sig]);
    expect(decodeSeal(forged)!.size).toBe('small');
    const at = qrOrigin(img.h, 'tl');
    const stamped = pasteAt(img, d.qr.draw(forged, QR_SIDE), at.x, at.y);
    expect((await checkCopy(stamped, d)).verdict).toBe('yours-altered');
  });
});

describe('a combined copy rearranged', () => {
  const combined = async () => {
    const d = deps();
    const out = await protectCopy(
      input(DEFAULT_QR, { share: { sides: 'both', combined: true } }),
      d,
    );
    const img = out.images[0]!;
    const [top, bottom] = regionsOf(img.w, img.h);
    return { d, img, top: top!, bottom: bottom! };
  };

  it('intact as exported', async () => {
    const { d, img } = await combined();
    expect((await checkCopy(img, d)).verdict).toBe('intact-yours');
  });

  it('cropped to one half is an alteration', async () => {
    const { d, img, top } = await combined();
    const half = cropRows(img, top.y, top.h);
    expect(d.qr.read(half)).not.toBeNull();
    expect((await checkCopy(half, d)).verdict).toBe('yours-altered');
  });

  it('with the halves swapped is an alteration', async () => {
    const { d, img, top, bottom } = await combined();
    const data = new Uint8ClampedArray(img.data);
    const stride = img.w * 4;
    data.set(
      img.data.subarray(top.y * stride, (top.y + top.h) * stride),
      bottom.y * stride,
    );
    data.set(
      img.data.subarray(bottom.y * stride, (bottom.y + bottom.h) * stride),
      top.y * stride,
    );
    expect((await checkCopy({ ...img, data }, d)).verdict).toBe(
      'yours-altered',
    );
  });

  it('with the bottom half alone, as a single copy, is an alteration', async () => {
    const { d, img, bottom } = await combined();
    const half = cropRows(img, bottom.y, bottom.h);
    expect(d.qr.read(half)).not.toBeNull();
    expect((await checkCopy(half, d)).verdict).toBe('yours-altered');
  });
});
