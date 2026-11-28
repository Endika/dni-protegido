import { describe, expect, it } from 'vitest';
import { setJfifDensity } from './jfif-density';

const jfif = (units: number, x: number, y: number) =>
  Uint8Array.from([
    0xff,
    0xd8,
    0xff,
    0xe0,
    0x00,
    0x10,
    0x4a,
    0x46,
    0x49,
    0x46,
    0x00,
    0x01,
    0x01,
    units,
    x >> 8,
    x & 255,
    y >> 8,
    y & 255,
    0x00,
    0x00,
  ]);
const TAIL = [0xff, 0xdb, 0x00, 0x03, 0x00, 0xff, 0xd9];
const withTail = (head: Uint8Array) => Uint8Array.from([...head, ...TAIL]);

describe('setJfifDensity', () => {
  it('rewrites units and density of an existing JFIF header', () => {
    const out = setJfifDensity(withTail(jfif(0, 1, 1)), 508);
    expect([...out.slice(13, 18)]).toEqual([1, 0x01, 0xfc, 0x01, 0xfc]);
    expect([...out.slice(20)]).toEqual(TAIL);
    expect(out.length).toBe(20 + TAIL.length);
  });

  it('does not touch the input', () => {
    const input = withTail(jfif(0, 1, 1));
    const copy = input.slice();
    setJfifDensity(input, 508);
    expect(input).toEqual(copy);
  });

  it('inserts a JFIF header unless the file starts with a whole one', () => {
    const exif = [0xff, 0xe1, 0x00, 0x04, 0x45, 0x78];
    const damaged = (at: number, v: number) =>
      jfif(0, 1, 1).map((b, i) => (i === at ? v : b));
    const inputs = [
      Uint8Array.from([0xff, 0xd8, ...exif, ...TAIL]),
      damaged(3, 0xe1),
      damaged(2, 0),
      damaged(7, 0),
      jfif(0, 1, 1).slice(0, 17),
    ];
    for (const input of inputs) {
      const out = setJfifDensity(input, 508);
      expect(out.length).toBe(input.length + 18);
      expect([...out.slice(0, 4)]).toEqual([0xff, 0xd8, 0xff, 0xe0]);
      expect([...out.slice(13, 18)]).toEqual([1, 0x01, 0xfc, 0x01, 0xfc]);
      expect([...out.slice(20)]).toEqual([...input.slice(2)]);
    }
    const whole = setJfifDensity(jfif(0, 1, 1).slice(0, 18), 508);
    expect(whole.length).toBe(18);
    expect([...whole.slice(13)]).toEqual([1, 0x01, 0xfc, 0x01, 0xfc]);
  });

  it('rejects data that is not a JPEG', () => {
    for (const bytes of [
      [1, 2, 3],
      [0x00, 0xd8, 0xff],
      [0xff, 0x00, 0xff],
    ]) {
      expect(() => setJfifDensity(Uint8Array.from(bytes), 508)).toThrow(
        'not a JPEG',
      );
    }
  });

  it('accepts every density that fits in 16 bits and rejects the rest', () => {
    for (const dpi of [0, 65536, 1.5]) {
      expect(() => setJfifDensity(withTail(jfif(0, 1, 1)), dpi)).toThrow(
        'density out of range',
      );
    }
    for (const dpi of [1, 65535]) {
      const out = setJfifDensity(withTail(jfif(0, 1, 1)), dpi);
      expect([...out.slice(14, 18)]).toEqual([
        dpi >> 8,
        dpi & 255,
        dpi >> 8,
        dpi & 255,
      ]);
    }
  });
});
