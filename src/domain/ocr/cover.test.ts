import { describe, expect, it } from 'vitest';
import { templateFor } from '../masking/templates';
import { coverReading } from './cover';
import type { OcrWord } from './match';

const word = (
  text: string,
  x: number,
  y: number,
  w: number,
  h: number,
): OcrWord => ({
  text,
  confidence: 90,
  bbox: { x, y, w, h },
});

describe('coverReading', () => {
  const back = templateFor('dni4', 'back');

  it('returns the template untouched when nothing was read', () => {
    expect(coverReading(back, 'back', 'dni4', [])).toBe(back);
  });

  it('adds the value lines found by what is printed, on top of the grown template', () => {
    const out = coverReading(back, 'back', 'dni4', [
      word('MADRID', 0.7, 0.3, 0.117, 0.047),
      word('IDESPCAAOO0000499999999R<<<<<<', 0.058, 0.671, 0.863, 0.057),
      word('ESPANOLA<ESPANOLA<<CARMEN<<<<<', 0.056, 0.825, 0.864, 0.055),
    ]);
    expect(out.some((b) => b.id === 'address-ocr1')).toBe(true);
    expect(out.find((b) => b.id === 'mrz')!.rect.h).toBeGreaterThanOrEqual(
      back.find((b) => b.id === 'mrz')!.rect.h,
    );
    for (const b of back) expect(out.map((o) => o.id)).toContain(b.id);
  });

  it('widens the printed dates of a passport, which prints its issue date in full', () => {
    const page = templateFor('passport', 'front');
    const out = coverReading(page, 'front', 'passport', [
      word('02 06 2021', 0.24, 0.5175, 0.16, 0.03),
    ]);
    const issue = (boxes: typeof page) =>
      boxes.find((b) => b.id === 'issueDate')!.rect;
    expect(issue(out).x).toBeLessThan(issue(page).x);
  });
});
