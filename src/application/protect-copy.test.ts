import { describe, expect, it } from 'vitest';
import {
  fakeKeyStore,
  fakeQrCodec,
  fakeRegistry,
  fakeTextRasterizer,
} from '../../tests/support/fakes';
import { makePassportPage } from '../../tests/support/passport';
import { makeCard } from '../../tests/support/synth';
import { formatCode } from '../domain/copy-code/code';
import { readHiddenCode } from '../domain/hidden-mark/tile';
import type { Raster } from '../domain/image/pixels';
import type { Box } from '../domain/masking/boxes';
import { decodeSeal } from '../domain/seal/format';
import { layoutWatermark, type GlyphRun } from '../domain/watermark/layout';
import { checkCopy } from './check-copy';
import { DEFAULT_QR, sealFingerprintBytes } from './export-layout';
import {
  imageParts,
  protectCopy,
  type ProtectDeps,
  type ProtectInput,
} from './protect-copy';

const box = (id: string, x: number, y: number, w: number, h: number): Box => ({
  id,
  zone: 'custom',
  rect: { x, y, w, h },
  on: true,
});

const front = makeCard(11);
const back = makeCard(12);

const input = (over: Partial<ProtectInput> = {}): ProtectInput => ({
  front,
  back,
  boxes: {
    front: [box('f', 0.05, 0.1, 0.2, 0.1)],
    back: [box('b', 0.5, 0.5, 0.2, 0.1)],
  },
  fields: {
    purpose: ' alquiler ',
    recipient: ' Inmobiliaria Sol ',
    date: new Date(Date.UTC(2026, 10, 26, 12)),
  },
  mode: 'bw',
  opacity: 0.35,
  share: { sides: 'both', combined: true },
  qr: DEFAULT_QR,
  ...over,
});

const deps = (over: Partial<ProtectDeps> = {}) => {
  const d = {
    keys: fakeKeyStore(),
    registry: fakeRegistry(),
    qr: fakeQrCodec(),
    rand: (n: number) => crypto.getRandomValues(new Uint8Array(n)),
    drawText: fakeTextRasterizer,
    ...over,
  };
  return d;
};

/** A text rasterizer that remembers the runs of every card it was asked to draw. */
const recording = () => {
  const seen: GlyphRun[][] = [];
  const drawText: ProtectDeps['drawText'] = (r, rs, o) => {
    seen.push([...rs]);
    return fakeTextRasterizer(r, rs, o);
  };
  return { seen, drawText };
};

const blackBox = (r: Raster, frac: number, cx: number, cy: number): Raster => {
  const side = Math.sqrt(frac * r.w * r.h);
  const x0 = Math.round(cx * r.w - side / 2);
  const y0 = Math.round(cy * r.h - side / 2);
  const data = new Uint8ClampedArray(r.data);
  for (let y = y0; y < y0 + side; y++) {
    for (let x = x0; x < x0 + side; x++) {
      data.set([0, 0, 0, 255], (y * r.w + x) * 4);
    }
  }
  return { w: r.w, h: r.h, data };
};

describe('protectCopy', () => {
  it('both + combined gives one 1712x2184 image with two seals', async () => {
    const d = deps();
    const out = await protectCopy(input(), d);
    expect(out.sealed).toBe(true);
    expect(out.images).toHaveLength(1);
    expect(out.parts).toEqual(['both']);
    expect([out.images[0]!.w, out.images[0]!.h]).toEqual([1712, 2184]);
    expect(await d.registry.list()).toHaveLength(1);
    const res = await checkCopy(out.images[0]!, d);
    expect(res.verdict).toBe('intact-yours');
    expect(res.code).toBe(out.code);
    expect(res.entry).toMatchObject({
      purpose: 'alquiler',
      recipient: 'Inmobiliaria Sol',
    });
  });

  it('both + separate gives two images with the same code, each intact, watermarked from the code and the next one', async () => {
    const { seen, drawText } = recording();
    const d = deps({ drawText });
    const out = await protectCopy(
      input({ share: { sides: 'both', combined: false } }),
      d,
    );
    expect(out.images).toHaveLength(2);
    for (const img of out.images) {
      expect([img.w, img.h]).toEqual([1712, 1080]);
      expect(await checkCopy(img, d)).toMatchObject({
        verdict: 'intact-yours',
        code: out.code,
      });
    }
    expect(await d.registry.list()).toHaveLength(1);
    const line = seen[0]![0]!.text;
    expect(seen[0]).toEqual(layoutWatermark(front.w, front.h, line, out.code));
    expect(seen[1]).toEqual(
      layoutWatermark(back.w, back.h, line, out.code + 1),
    );
  });

  it('a single side gives one image', async () => {
    const d = deps();
    const out = await protectCopy(
      input({ share: { sides: 'front', combined: true } }),
      d,
    );
    expect(out.images).toHaveLength(1);
    expect(out.images[0]!.h).toBe(1080);
    expect((await checkCopy(out.images[0]!, d)).verdict).toBe('intact-yours');
    expect((await d.registry.list())[0]!.sides).toBe('front');
  });

  it('a 2 % box after export is yours-altered, on either half', async () => {
    const d = deps();
    const { images } = await protectCopy(input(), d);
    for (const cy of [0.2, 0.8]) {
      const res = await checkCopy(blackBox(images[0]!, 0.02, 0.4, cy), d);
      expect(res.verdict, `box at ${cy}`).toBe('yours-altered');
    }
  });

  it('another keystore reports invalid-signature', async () => {
    const out = await protectCopy(input(), deps());
    const res = await checkCopy(out.images[0]!, deps());
    expect(res.verdict).toBe('invalid-signature');
    expect(res.entry).toBeNull();
  });

  it('with the QR blanked the hidden code is still found', async () => {
    const d = deps();
    const out = await protectCopy(
      input({ share: { sides: 'front', combined: false } }),
      d,
    );
    const img = out.images[0]!;
    const data = new Uint8ClampedArray(img.data);
    for (let y = 800; y < img.h; y++) {
      for (let x = 1300; x < img.w; x++)
        data.set([255, 255, 255, 255], (y * img.w + x) * 4);
    }
    const res = await checkCopy({ ...img, data }, d);
    expect(res.verdict).toBe('no-seal');
    expect(res.code).toBe(out.code);
    expect(res.entry?.code).toBe(out.code);
  });

  it('without a key it still marks the image but writes no registry entry', async () => {
    const keys = { ...fakeKeyStore(), available: async () => false };
    const d = deps({ keys });
    const out = await protectCopy(
      input({ share: { sides: 'front', combined: false } }),
      d,
    );
    expect(out.sealed).toBe(false);
    expect(await d.registry.list()).toHaveLength(0);
    expect(readHiddenCode(out.images[0]!)?.code).toBe(out.code);
    expect(formatCode(out.code)).toMatch(/^DP-/);
    expect((await checkCopy(out.images[0]!, d)).verdict).toBe('no-seal');
  });

  it('without a key the watermark is still drawn', async () => {
    const keys = { ...fakeKeyStore(), available: async () => false };
    const { seen, drawText } = recording();
    await protectCopy(
      input({ share: { sides: 'front', combined: false } }),
      deps({ keys, drawText }),
    );
    expect(seen[0]!.length).toBeGreaterThan(0);
  });

  it('a back-only export checks intact', async () => {
    const d = deps();
    const out = await protectCopy(
      input({ share: { sides: 'back', combined: false } }),
      d,
    );
    expect(out.images).toHaveLength(1);
    expect((await checkCopy(out.images[0]!, d)).verdict).toBe('intact-yours');
    expect((await d.registry.list())[0]!.sides).toBe('back');
  });

  it('exports the one face the person gave, with no other card at all', async () => {
    const d = deps();
    const backOnly = input({ share: { sides: 'back', combined: false } });
    delete backOnly.front;
    const out = await protectCopy(backOnly, d);
    expect(out.images).toHaveLength(1);
    expect(out.parts).toEqual(['back']);
    expect((await checkCopy(out.images[0]!, d)).verdict).toBe('intact-yours');
    const frontOnly = input({ share: { sides: 'front', combined: false } });
    delete frontOnly.back;
    const one = await protectCopy(frontOnly, d);
    expect(one.images).toHaveLength(1);
    expect((await checkCopy(one.images[0]!, d)).verdict).toBe('intact-yours');
  });

  it('refuses a share that names a face with no card', async () => {
    const noFront = input();
    delete noFront.front;
    await expect(
      protectCopy(
        { ...noFront, share: { sides: 'front', combined: false } },
        deps(),
      ),
    ).rejects.toThrow('no front');
  });

  it('oversized text fails before any pixel work', async () => {
    const { seen, drawText } = recording();
    const f = input().fields;
    await expect(
      protectCopy(
        input({
          fields: { ...f, purpose: 'ñ'.repeat(40), recipient: 'ñ'.repeat(40) },
        }),
        deps({ drawText }),
      ),
    ).rejects.toMatchObject({ reason: 'seal-too-big' });
    expect(seen).toHaveLength(0);
  });

  it('uses one local calendar date for watermark, registry and seal', async () => {
    const { seen, drawText } = recording();
    const d = deps({ drawText });
    const f = input().fields;
    const out = await protectCopy(
      input({
        fields: { ...f, date: new Date(2026, 10, 27, 0, 30) },
        share: { sides: 'front', combined: false },
      }),
      d,
    );
    expect(seen[0]![0]!.text).toContain('27/11/2026');
    expect((await d.registry.list())[0]!.date).toBe('2026-11-27');
    const read = d.qr.read(out.images[0]!);
    expect(
      decodeSeal(read!.bytes)!.payload.date.toISOString().slice(0, 10),
    ).toBe('2026-11-27');
  });

  it('toggling mode keeps boxes and fields', async () => {
    const rand = () => new Uint8Array([1, 2, 3, 4]);
    const bw = await protectCopy(
      input({ mode: 'bw', share: { sides: 'front', combined: false } }),
      deps({ rand }),
    );
    const colour = await protectCopy(
      input({ mode: 'color', share: { sides: 'front', combined: false } }),
      deps({ rand }),
    );
    const at = (r: Raster, x: number, y: number) => [
      ...r.data.slice((y * r.w + x) * 4, (y * r.w + x) * 4 + 3),
    ];
    const px = at(colour.images[0]!, 200, 150);
    expect(at(bw.images[0]!, 200, 150)).toEqual(px);
    expect(px[0]).toBeGreaterThanOrEqual(25);
    expect(px[2]).toBeGreaterThan(px[0]!);
    const [r, g, b] = at(bw.images[0]!, 1000, 700);
    expect(r === g && g === b).toBe(true);
    const [cr, cg, cb] = at(colour.images[0]!, 1000, 700);
    expect(cr === cg && cg === cb).toBe(false);
    expect(bw.code).toBe(colour.code);
  });

  it('rejects invalid fields and oversized seals without trimming', async () => {
    const d = deps();
    const f = input().fields;
    await expect(
      protectCopy(input({ fields: { ...f, purpose: ' ' } }), d),
    ).rejects.toMatchObject({ name: 'ProtectError', reason: 'fields' });
    await expect(
      protectCopy(
        input({
          fields: { ...f, purpose: 'ñ'.repeat(40), recipient: 'ñ'.repeat(40) },
        }),
        d,
      ),
    ).rejects.toMatchObject({ reason: 'seal-too-big' });
    await expect(
      protectCopy(input({ fields: { ...f, date: new Date(2200, 0, 1) } }), d),
    ).rejects.toMatchObject({ reason: 'seal-too-big' });
    expect(await d.registry.list()).toHaveLength(0);
    const unsealed = await protectCopy(
      input({
        qr: { ...DEFAULT_QR, enabled: false },
        fields: { ...f, purpose: 'ñ'.repeat(40), recipient: 'ñ'.repeat(40) },
      }),
      d,
    );
    expect(unsealed.sealed).toBe(false);
  });

  it('refuses a reserved code that already belongs to another copy, before any pixel work', async () => {
    const d = deps();
    await protectCopy(input({ code: 777 }), d);
    const { seen, drawText } = recording();
    await expect(
      protectCopy(
        input({ code: 777, fields: { ...input().fields, recipient: 'Otro' } }),
        { ...d, drawText },
      ),
    ).rejects.toMatchObject({ reason: 'code-taken' });
    expect(seen).toHaveLength(0);
    expect(await d.registry.find(777)).toMatchObject({
      recipient: 'Inmobiliaria Sol',
    });
  });

  it('uses the code the caller reserved so it can be shown beforehand', async () => {
    const d = deps();
    const out = await protectCopy(input({ code: 123456 }), d);
    expect(out.code).toBe(123456);
    expect(await d.registry.find(123456)).not.toBeNull();
  });

  it('maps a registry conflict that find missed to code-taken', async () => {
    const registry = fakeRegistry();
    await registry.add({
      code: 5,
      purpose: 'x',
      recipient: 'y',
      date: '2026-11-26',
      sides: 'both',
    });
    const racing = { ...registry, find: async () => null };
    await expect(
      protectCopy(input({ code: 5 }), deps({ registry: racing })),
    ).rejects.toMatchObject({ reason: 'code-taken' });
  });
});

const page = await makePassportPage();

const passportInput = (): ProtectInput => ({
  front: page,
  boxes: { front: [box('f', 0.05, 0.1, 0.2, 0.1)], back: [] },
  fields: {
    purpose: 'alquiler',
    recipient: 'Inmobiliaria Sol',
    date: new Date(Date.UTC(2026, 10, 26, 12)),
  },
  mode: 'bw',
  opacity: 0.35,
  share: { sides: 'front', combined: false },
  qr: DEFAULT_QR,
  kind: 'passport',
});

describe('protectCopy of a passport data page', () => {
  const passport = passportInput;

  it('records the document type, which a DNI copy leaves out', async () => {
    const d = deps();
    await protectCopy(passport(), d);
    expect((await d.registry.list())[0]!.document).toBe('passport');
    const dni = deps();
    await protectCopy(input(), dni);
    expect((await dni.registry.list())[0]).not.toHaveProperty('document');
  });

  it('gives one image at the page size, sealed in its own bottom-right corner, and it checks as intact', async () => {
    const d = deps();
    const out = await protectCopy(passport(), d);
    expect(out.images).toHaveLength(1);
    expect([out.images[0]!.w, out.images[0]!.h]).toEqual([1712, 1205]);
    expect(await d.registry.list()).toHaveLength(1);
    const res = await checkCopy(out.images[0]!, d);
    expect(res.verdict).toBe('intact-yours');
    expect(res.code).toBe(out.code);
  });

  it('the seal sits at the bottom of the page, not where an ID-1 card would put it', async () => {
    const out = await protectCopy(passport(), deps());
    const image = out.images[0]!;
    const plain = await protectCopy(passport(), deps({ keys: noSeal() }));
    const changedRows = new Set<number>();
    for (let y = 0; y < image.h; y++)
      for (let x = 0; x < image.w; x++) {
        const o = (y * image.w + x) * 4;
        if (image.data[o] !== plain.images[0]!.data[o]) changedRows.add(y);
      }
    expect(Math.max(...changedRows)).toBeGreaterThan(image.h - 40);
  });

  it('refuses a request for a back that a passport does not have', async () => {
    await expect(
      protectCopy(
        { ...passport(), share: { sides: 'both', combined: true } },
        deps(),
      ),
    ).rejects.toThrow('no back');
  });

  it('a covered corner of the page breaks the seal', async () => {
    const d = deps();
    const out = await protectCopy(passport(), d);
    const image = out.images[0]!;
    const altered = blackBox(image, 0.2, 0.3, 0.4);
    expect((await checkCopy(altered, d)).verdict).toBe('yours-altered');
  });
});

const noSeal = () => ({ ...fakeKeyStore(), available: async () => false });

describe('imageParts', () => {
  it('names what each returned image holds, in order', () => {
    expect(imageParts({ sides: 'both', combined: true })).toEqual(['both']);
    expect(imageParts({ sides: 'both', combined: false })).toEqual([
      'front',
      'back',
    ]);
    expect(imageParts({ sides: 'back', combined: true })).toEqual(['back']);
  });
});

describe('the seal text budget per document', () => {
  const utf8 = (bytes: number) =>
    'ñ'.repeat(bytes >> 1) + 'a'.repeat(bytes & 1);
  const textOf = (bytes: number) => ({
    purpose: utf8(Math.min(bytes, 80)),
    recipient: utf8(Math.max(0, bytes - 80)),
  });
  const cases = [
    ['dni', 126, () => input({ share: { sides: 'front', combined: false } })],
    ['passport', 108, () => ({ ...passportInput() })],
  ] as const;

  for (const [kind, budget, make] of cases) {
    it(`${kind}: ${budget} bytes of text still seal and check as intact`, async () => {
      expect(sealFingerprintBytes(kind)).toBe(129 + (kind === 'dni' ? 0 : 18));
      const d = deps();
      const out = await protectCopy(
        { ...make(), fields: { ...make().fields, ...textOf(budget) } },
        d,
      );
      expect(out.sealed).toBe(true);
      expect((await checkCopy(out.images[0]!, d)).verdict).toBe('intact-yours');
    });

    it(`${kind}: one byte more is refused before any pixel work`, async () => {
      const { seen, drawText } = recording();
      await expect(
        protectCopy(
          { ...make(), fields: { ...make().fields, ...textOf(budget + 1) } },
          deps({ drawText }),
        ),
      ).rejects.toMatchObject({ reason: 'seal-too-big' });
      expect(seen).toHaveLength(0);
    });
  }
});

describe('a storage failure does not stop the export', () => {
  const broken: [string, () => Partial<ProtectDeps>][] = [
    [
      'key generation',
      () => ({
        keys: {
          ...fakeKeyStore(),
          alg: async () => {
            throw new Error('no algorithm');
          },
        },
      }),
    ],
    [
      'the first signature',
      () => ({
        keys: {
          ...fakeKeyStore(),
          sign: async () => {
            throw new Error('no key');
          },
        },
      }),
    ],
    [
      'the registry write',
      () => ({
        registry: {
          ...fakeRegistry(),
          add: async () => {
            throw new Error('quota');
          },
        },
      }),
    ],
  ];

  it.each(broken)(
    'when %s fails the copy keeps its watermark and hidden code, with no seal',
    async (_name, over) => {
      const d = deps(over());
      const out = await protectCopy(input(), d);
      expect(out.sealed).toBe(false);
      expect(d.qr.read(out.images[0]!)).toBeNull();
      expect(readHiddenCode(out.images[0]!)?.code).toBe(out.code);
    },
  );
});
