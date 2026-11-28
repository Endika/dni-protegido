import { describe, expect, it } from 'vitest';
import {
  decodeSeal,
  encodeSeal,
  QR_V13_M_BYTES,
  SIGNATURE_BYTES,
  sealFits,
  sealTextBytesLeft,
  sealTextBudget,
  type SealPayload,
} from './format';
import { DEFAULT_PLACEMENT } from './placement';

const fp = (n: number) =>
  Uint8Array.from({ length: n }, (_, i) => (i * 37 + 11) & 0xff);

const base: SealPayload = {
  placement: DEFAULT_PLACEMENT,
  alg: 'Ed25519',
  code: 0x2abcdef1,
  purpose: 'Alquiler de vivienda',
  recipient: 'Inmobiliaria Peñalver',
  date: new Date(Date.UTC(2026, 10, 26)),
  gx: 24,
  gy: 15,
  fp: fp(129),
};

const withSig = (p: SealPayload) => {
  const signed = encodeSeal(p);
  const sig = Uint8Array.from({ length: SIGNATURE_BYTES }, (_, i) => 200 - i);
  return { signed, sig, all: Uint8Array.from([...signed, ...sig]) };
};

describe('encodeSeal / decodeSeal', () => {
  it.each<[string, SealPayload]>([
    ['accents', base],
    ['P-256', { ...base, alg: 'P-256' }],
    [
      'eñes and ñ at the limits',
      { ...base, purpose: 'ñ'.repeat(40), recipient: 'é'.repeat(40) },
    ],
    ['combined grid', { ...base, gy: 30, fp: fp(264) }],
    ['epoch date', { ...base, date: new Date(0) }],
    ['code zero', { ...base, code: 0 }],
    ['max code', { ...base, code: 0x3fffffff }],
    ['leading BOM', { ...base, purpose: '\uFEFFAlquiler' }],
    ['empty fingerprint', { ...base, fp: new Uint8Array(0) }],
    [
      'the last date and a field of 255 bytes',
      {
        ...base,
        date: new Date(65_535 * 86_400_000),
        purpose: 'a'.repeat(255),
      },
    ],
    [
      'the smallest seal',
      { ...base, purpose: '', recipient: '', fp: new Uint8Array(0) },
    ],
  ])('round-trips %s', (_name, p) => {
    const { signed, sig, all } = withSig(p);
    const decoded = decodeSeal(all);
    expect(decoded).not.toBeNull();
    expect(decoded!.payload).toEqual(p);
    expect(decoded!.signed).toEqual(signed);
    expect(decoded!.sig).toEqual(sig);
    all.fill(0);
    expect(decoded!.signed).toEqual(signed);
  });

  it('lays the header out as documented', () => {
    const bytes = encodeSeal({
      ...base,
      purpose: 'ab',
      recipient: 'c',
      fp: fp(2),
    });
    const days = Math.floor(Date.UTC(2026, 10, 26) / 86400000);
    expect([...bytes]).toEqual([
      1,
      0,
      0x2a,
      0xbc,
      0xde,
      0xf1,
      days >> 8,
      days & 0xff,
      24,
      15,
      2,
      97,
      98,
      1,
      99,
      ...fp(2),
    ]);
  });

  it('drops the time of day', () => {
    const p = { ...base, date: new Date(Date.UTC(2026, 10, 26, 23, 59)) };
    expect(decodeSeal(withSig(p).all)!.payload.date).toEqual(
      new Date(Date.UTC(2026, 10, 26)),
    );
  });

  it.each<[string, Partial<SealPayload>, string]>([
    ['NaN date', { date: new Date(NaN) }, 'seal date out of range'],
    [
      'date before 1970',
      { date: new Date(-86_400_000) },
      'seal date out of range',
    ],
    [
      'date after 2149',
      { date: new Date(65_536 * 86_400_000) },
      'seal date out of range',
    ],
    ['negative code', { code: -1 }, 'seal code out of range'],
    ['code over 30 bits', { code: 2 ** 30 }, 'seal code out of range'],
    ['fractional code', { code: 1.5 }, 'seal code out of range'],
    [
      'a field longer than a length byte',
      { purpose: 'a'.repeat(256) },
      'seal field too long',
    ],
  ])('throws on %s', (_name, patch, message) => {
    expect(() => encodeSeal({ ...base, ...patch })).toThrow(message);
  });

  it.each<[string, (b: Uint8Array) => Uint8Array]>([
    ['empty', () => new Uint8Array(0)],
    ['too short', (b) => b.slice(0, 20)],
    ['unknown version', (b) => Uint8Array.from(b, (x, i) => (i === 0 ? 3 : x))],
    [
      'unknown algorithm',
      (b) => Uint8Array.from(b, (x, i) => (i === 1 ? 9 : x)),
    ],
    [
      'purpose length overruns',
      (b) => Uint8Array.from(b, (x, i) => (i === 10 ? 255 : x)),
    ],
    [
      'invalid UTF-8',
      (b) => Uint8Array.from(b, (x, i) => (i === 11 ? 0xff : x)),
    ],
  ])('decodes null when %s', (_name, damage) => {
    expect(decodeSeal(damage(withSig(base).all))).toBeNull();
  });

  it('decodes null for a seal one byte under the least, a recipient overrunning by one and a missing recipient', () => {
    const { signed, sig, all } = withSig({ ...base, fp: new Uint8Array(0) });
    const overrun = all.slice();
    overrun[31]! += 1;
    expect([
      decodeSeal(withSig(base).all.slice(0, 74)),
      decodeSeal(overrun),
      decodeSeal(Uint8Array.from([...signed.subarray(0, 31), ...sig])),
    ]).toEqual([null, null, null]);
  });
});

describe('seal text budget', () => {
  it('shrinks by one byte per fingerprint byte', () => {
    expect(sealTextBudget(129)).toBe(126);
    expect(sealTextBudget(147)).toBe(108);
  });

  it.each([
    ['', '', 126],
    ['abc', 'Peñalver', 126 - 3 - 9],
    ['a'.repeat(60), 'b'.repeat(67), -1],
  ])('%j + %j leaves %i', (purpose, recipient, left) => {
    expect(sealTextBytesLeft(purpose, recipient, 129)).toBe(left);
  });
});

describe('sealFits', () => {
  it('cites the QR v13-M byte capacity', () => {
    expect(QR_V13_M_BYTES).toBe(331);
  });

  it.each<[string, SealPayload, boolean]>([
    [
      '40-char fields on a single card',
      {
        ...base,
        purpose: 'a'.repeat(40),
        recipient: 'b'.repeat(40),
        fp: fp(129),
      },
      true,
    ],
    ['accented text', base, true],
    [
      'exactly at capacity',
      { ...base, purpose: 'a', recipient: 'b', fp: fp(331 - 64 - 10 - 4) },
      true,
    ],
    [
      'one byte over',
      { ...base, purpose: 'a', recipient: 'b', fp: fp(331 - 64 - 10 - 4 + 1) },
      false,
    ],
    ['emoji in the purpose', { ...base, purpose: 'Alquiler 🏠' }, false],
    ['emoji in the recipient', { ...base, recipient: '❤️ Banco' }, false],
    [
      'text budget exactly',
      { ...base, purpose: 'a'.repeat(60), recipient: 'b'.repeat(66) },
      true,
    ],
    [
      'text budget plus one',
      { ...base, purpose: 'a'.repeat(60), recipient: 'b'.repeat(67) },
      false,
    ],
    [
      '40 two-byte characters in each field',
      { ...base, purpose: 'ñ'.repeat(40), recipient: 'é'.repeat(40) },
      false,
    ],
    ['flag', { ...base, recipient: '🇪🇸 Banco' }, false],
    ['keycap', { ...base, purpose: '1️⃣' }, false],
    ['ZWJ sequence', { ...base, purpose: '👨\u200D👩' }, false],
    ['skin tone', { ...base, purpose: '👍🏽' }, false],
    ['registered mark', { ...base, recipient: 'Banco®' }, true],
    ['trademark', { ...base, recipient: 'Marca™' }, true],
    ['emoji-style copyright', { ...base, recipient: 'Marca©\uFE0F' }, false],
    ['field too long to encode', { ...base, purpose: 'a'.repeat(300) }, false],
  ])('%s', (_name, p, expected) => {
    expect(sealFits(p)).toBe(expected);
  });
});

describe('seal placement', () => {
  it('the default placement keeps the version 1 bytes', () => {
    const { signed } = withSig(base);
    expect(signed[0]).toBe(1);
    expect(signed[1]).toBe(0);
    const { all } = withSig(base);
    expect(decodeSeal(all)!.payload.placement).toEqual(DEFAULT_PLACEMENT);
  });

  it.each(['tl', 'tr', 'bl'] as const)(
    '%s round-trips as version 2 at the same length',
    (corner) => {
      const placement = { corner, part: 'single' } as const;
      const { all, signed } = withSig({ ...base, placement });
      expect(signed[0]).toBe(2);
      expect(signed[1]! & 2).toBe(0);
      expect(signed.length).toBe(withSig(base).signed.length);
      expect(decodeSeal(all)!.payload.placement).toEqual(placement);
    },
  );

  it('always writes the size bit as normal and reads a set bit as small', () => {
    const { all, signed } = withSig({
      ...base,
      placement: { corner: 'tl', part: 'single' },
    });
    expect(signed[1]! & 2).toBe(0);
    expect(decodeSeal(all)!.size).toBe('normal');
    const forged = all.slice();
    forged[1] = forged[1]! | 2;
    expect(decodeSeal(forged)!.size).toBe('small');
  });

  it('rejects a version 2 seal that says the default placement or has stray bits', () => {
    const { all } = withSig({
      ...base,
      placement: { corner: 'tl', part: 'single' },
    });
    const bad = (b1: number) => {
      const copy = all.slice();
      copy[1] = b1;
      return decodeSeal(copy);
    };
    expect(bad(0b1100)).toBeNull();
    expect(bad(0b110000)).toBeNull();
    expect(bad(0b1000000)).toBeNull();
  });

  it('binds the region: top and bottom round-trip, and the default corner with a region is version 2', () => {
    for (const part of ['top', 'bottom'] as const) {
      const placement = { corner: 'br', part } as const;
      const { all, signed } = withSig({ ...base, placement });
      expect(signed[0]).toBe(2);
      expect(signed.length).toBe(withSig(base).signed.length);
      expect(decodeSeal(all)!.payload.placement).toEqual(placement);
    }
  });
});
