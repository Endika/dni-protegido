import { describe, expect, it } from 'vitest';
import { psnr } from '../../../tests/support/psnr';
import { makeCard, addWatermark } from '../../../tests/support/synth';
import { toGray } from '../image/pixels';
import { embedHiddenCode, readHiddenCode } from './tile';

const CODE = 0x2a5b3c1d & 0x3fffffff;
const base = addWatermark(makeCard(11), 11);
const marked = embedHiddenCode(base, CODE);

describe('embedHiddenCode', () => {
  it('keeps size and alpha', () => {
    expect(marked.w).toBe(base.w);
    expect(marked.h).toBe(base.h);
    const alpha = marked.data.filter((_, i) => i % 4 === 3);
    expect(alpha.every((a) => a === 255)).toBe(true);
  });

  it('does not touch its input', () => {
    const before = base.data.toString();
    embedHiddenCode(base, CODE);
    expect(base.data.toString()).toBe(before);
  });

  it('adds the same delta to R, G and B', () => {
    for (let i = 0; i < base.data.length; i += 4 * 997) {
      const d = marked.data[i]! - base.data[i]!;
      expect(
        Math.abs(marked.data[i + 1]! - base.data[i + 1]! - d),
      ).toBeLessThanOrEqual(1);
      expect(
        Math.abs(marked.data[i + 2]! - base.data[i + 2]! - d),
      ).toBeLessThanOrEqual(1);
    }
  });

  it('is invisible enough: PSNR at least 38 dB', () => {
    expect(psnr(base, marked)).toBeGreaterThanOrEqual(38);
  });

  it('is deterministic', () => {
    expect(embedHiddenCode(base, CODE).data.toString()).toBe(
      marked.data.toString(),
    );
  });
});

describe('readHiddenCode', () => {
  it('recovers the code from a clean marked colour raster', () => {
    const read = readHiddenCode(marked);
    expect(read?.code).toBe(CODE);
    expect(read!.confidence).toBeGreaterThanOrEqual(6);
  });

  it('recovers the code from a gray raster', () => {
    const gray = embedHiddenCode(toGray(base), CODE);
    expect(readHiddenCode(gray)?.code).toBe(CODE);
  });

  it.each([0, 1, 0x3fffffff])('round-trips code %i', (code) => {
    expect(readHiddenCode(embedHiddenCode(base, code))?.code).toBe(code);
  });
});
