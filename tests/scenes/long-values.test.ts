import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import type { Box } from '../../src/domain/masking/boxes';
import {
  templateFor,
  type Model,
  type Side,
} from '../../src/domain/masking/templates';

const W = 1712;
const H = 1080;

/** Where each model's values start and how wide a character prints, as a share of the card (measured on the PRADO specimens). */
const PRINT: Record<
  Model,
  { side: Side; pitch: number; start: Record<string, number> }
> = {
  dni4: {
    side: 'back',
    pitch: 0.0168,
    start: { parents: 0.287, address: 0.287, birthplace: 0.287 },
  },
  dni3: {
    side: 'back',
    pitch: 0.0168,
    start: { parents: 0.287, address: 0.049, birthplace: 0.287 },
  },
  dnie2: {
    side: 'back',
    pitch: 0.0211,
    start: { parents: 0.037, address: 0.033, birthplace: 0.033 },
  },
  passport: { side: 'front', pitch: 0.0172, start: { birthplace: 0.305 } },
};

const VALUES: Record<string, string> = {
  parents: 'JOSE ANTONIO / MARIA DEL CARMEN',
  address: 'PASEO DE LA CASTELLANA 100 PISO 3 B',
  birthplace: 'VILLANUEVA DE LA SERENA (BADAJOZ)',
};

/** Ink a long, compound value leaves outside the template's boxes, written where the specimen starts each one. */
async function uncoveredInk(model: Model): Promise<number> {
  const { side, pitch, start } = PRINT[model];
  const boxes = templateFor(model, side).filter((b) => b.zone in start);
  const lines = boxes
    .map((b: Box) => {
      const text = VALUES[b.zone]!;
      const size = Math.min(0.045, b.rect.h * 0.4) * H;
      return `<text x="${start[b.zone]! * W}" y="${(b.rect.y + b.rect.h * 0.6) * H}" font-family="DejaVu Sans Mono, monospace" font-size="${size}" textLength="${text.length * pitch * W}" lengthAdjust="spacingAndGlyphs" fill="#000">${text}</text>`;
    })
    .join('');
  const { data } = await sharp(
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#fff"/>${lines}</svg>`,
    ),
  )
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const covered = (x: number, y: number) =>
    boxes.some(
      (b) =>
        b.on &&
        x >= b.rect.x * W &&
        x < (b.rect.x + b.rect.w) * W &&
        y >= b.rect.y * H &&
        y < (b.rect.y + b.rect.h) * H,
    );
  let [ink, bare] = [0, 0];
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++)
      if (data[y * W + x]! < 110) {
        ink++;
        if (!covered(x, y)) bare++;
      }
  expect(ink).toBeGreaterThan(0);
  return bare;
}

describe('long and compound values', () => {
  for (const model of ['dni4', 'dni3', 'dnie2', 'passport'] as const)
    it(`${model}: the template alone covers its long names, street and birthplace`, async () => {
      expect(await uncoveredInk(model)).toBe(0);
    });
});
