import { describe, expect, it } from 'vitest';
import { formatCode, newCode, parseCode } from './code';

const fixed = (bytes: number[]) => (n: number) =>
  Uint8Array.from(bytes.slice(0, n));

describe('formatCode', () => {
  it.each([
    [0, 'DP-000000'],
    [1, 'DP-000001'],
    [31, 'DP-00000Z'],
    [32, 'DP-000010'],
    [2 ** 30 - 1, 'DP-ZZZZZZ'],
  ])('formats %i as %s', (n, expected) => {
    expect(formatCode(n)).toBe(expected);
  });
});

describe('parseCode', () => {
  it('round-trips', () => {
    expect(formatCode(parseCode('DP-7F3K2M')!)).toBe('DP-7F3K2M');
  });

  it.each([
    ['DP-000001', 1],
    ['dp-00000z', 31],
    ['DP-OOOOO1', 1],
    ['DP-0000IL', 33],
    ['dp-oi1l00', 1 * 32 ** 4 + 1 * 32 ** 3 + 1 * 32 ** 2],
    ['DP-ZZZZZZ', 2 ** 30 - 1],
    ['DP-1O0000', 32 ** 5],
  ])('parses %s', (s, expected) => {
    expect(parseCode(s)).toBe(expected);
  });

  it.each([
    [''],
    ['7F3K2M'],
    ['DP-7F3K2'],
    ['DP-7F3K2MM'],
    ['DP-7F3KU2'],
    ['DP-7F3K2!'],
    [' DP-7F3K2M'],
    ['DP-7F3K2M '],
    ['XDP-7F3K2M'],
    ['DP7F3K2M'],
    ['XX-7F3K2M'],
  ])('rejects %j', (s) => {
    expect(parseCode(s)).toBeNull();
  });
});

describe('newCode', () => {
  it('asks for 4 bytes and masks to 30 bits', () => {
    let asked = -1;
    const code = newCode((n) => {
      asked = n;
      return Uint8Array.from([0xff, 0xff, 0xff, 0xff]);
    });
    expect(asked).toBe(4);
    expect(code).toBe(2 ** 30 - 1);
  });

  it.each([
    [[0, 0, 0, 0], 0],
    [[1, 0, 0, 0], 1],
    [[0, 1, 0, 0], 256],
    [[0, 0, 1, 0], 65536],
    [[0, 0, 0, 1], 16777216],
    [[0, 0, 0, 0x40], 0],
    [[0, 0, 0, 0x80], 0],
    [[0, 0, 0, 0x3f], 0x3f000000],
  ])('maps bytes %j to %i', (bytes, expected) => {
    expect(newCode(fixed(bytes))).toBe(expected);
  });

  it('stays below 2^30 for 10 000 pseudo-random draws', () => {
    let s = 12345;
    const rand = (n: number) => {
      const out = new Uint8Array(n);
      for (let i = 0; i < n; i++) {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        out[i] = s >>> 24;
      }
      return out;
    };
    for (let i = 0; i < 10_000; i++) {
      const c = newCode(rand);
      expect(c).toBeGreaterThanOrEqual(0);
      expect(c).toBeLessThan(2 ** 30);
    }
  });
});
