import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../random/mulberry32';
import { BCH, bchDecode, bchEncode } from './bch';

const MESSAGES = [0, 1, 0x3fffffff, 0x15555555, 0x2aaaaaaa, 123456789];

function flip(word: Uint8Array, count: number, seed: number): Uint8Array {
  const rnd = mulberry32(seed);
  const out = word.slice();
  const hit = new Set<number>();
  while (hit.size < count) hit.add(Math.floor(rnd() * BCH.N));
  for (const i of hit) out[i] = out[i]! ^ 1;
  return out;
}

describe('BCH(63,30,t=6)', () => {
  it('has the documented parameters', () => {
    expect(BCH).toEqual({ N: 63, K: 30, T: 6 });
  });

  it.each(MESSAGES)('round-trips %i without errors', (msg) => {
    expect(bchDecode(bchEncode(msg))).toEqual({ msg, errors: 0 });
  });

  it('is systematic: the message sits after 33 parity bits', () => {
    const cw = bchEncode(0b101);
    expect(Array.from(cw.slice(33, 36))).toEqual([1, 0, 1]);
    expect(cw.slice(36).every((b) => b === 0)).toBe(true);
  });

  it.each(MESSAGES.flatMap((m) => [1, 2, 3].map((s) => [m, s] as const)))(
    'corrects 6 flipped bits of %i (pattern %i)',
    (msg, seed) => {
      const noisy = flip(bchEncode(msg), 6, seed);
      const sent = noisy.slice();
      expect(bchDecode(noisy)).toEqual({ msg, errors: 6 });
      expect(noisy).toEqual(sent);
    },
  );

  it.each([1, 2, 3, 4, 5])('corrects %i flipped bits', (count) => {
    const noisy = flip(bchEncode(987654321), count, 40 + count);
    expect(bchDecode(noisy)).toEqual({ msg: 987654321, errors: count });
  });

  it('corrects a pattern where Berlekamp-Massey keeps the locator length', () => {
    const noisy = bchEncode(987654321);
    for (const i of [0, 1, 2, 26]) noisy[i] = noisy[i]! ^ 1;
    expect(bchDecode(noisy)).toEqual({ msg: 987654321, errors: 4 });
  });

  // An 8-bit pattern can land within 6 bits of another codeword (about 1 % of
  // patterns, e.g. seed 1); callers gate on the sync score for those.
  it.each(MESSAGES.flatMap((m) => [2, 3, 4].map((s) => [m, s] as const)))(
    'rejects 8 flipped bits of %i (pattern %i)',
    (msg, seed) => {
      expect(bchDecode(flip(bchEncode(msg), 8, seed))).toBeNull();
    },
  );
});
