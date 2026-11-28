import { describe, expect, it } from 'vitest';
import { crop, jpeg, resize } from '../../../tests/support/attacks';
import { psnr } from '../../../tests/support/psnr';
import {
  addWatermark,
  makeCard,
  stackSides,
} from '../../../tests/support/synth';
import { toGray, type Raster } from '../image/pixels';
import { mulberry32 } from '../random/mulberry32';
import { embedHiddenCode, readHiddenCode } from './tile';

const ATTACKS: [string, (r: Raster) => Promise<Raster>][] = [
  ['JPEG q70', (r) => jpeg(r, 70)],
  ['resize 50 %', (r) => resize(r, Math.round(r.w / 2), Math.round(r.h / 2))],
  ['crop 10 % of the right edge', (r) => crop(r, 0, 0, 0.1, 0)],
];

const codeOf = (seed: number) => (mulberry32(seed)() * 2 ** 30) >>> 0;

const cards: [string, number, Raster][] = [1, 2, 3].flatMap((n) => [
  ['gray', n, toGray(addWatermark(makeCard(n), n))] as [string, number, Raster],
  ['colour', n + 3, addWatermark(makeCard(n + 3), n + 3)] as [
    string,
    number,
    Raster,
  ],
]);
const combined = addWatermark(stackSides(makeCard(7), makeCard(8)), 7);

describe.each([
  ...cards.map(
    ([kind, seed, base]) => [`${kind} card ${seed}`, base, seed] as const,
  ),
  ['combined two-side raster', combined, 7] as const,
])('hidden mark on %s', (_name, base, seed) => {
  const code = codeOf(seed);
  const marked = embedHiddenCode(base, code);

  it('stays at least 38 dB from the original', () => {
    expect(psnr(base, marked)).toBeGreaterThanOrEqual(38);
  });

  it.each(ATTACKS)('is read exactly after %s', async (_attack, run) => {
    expect(readHiddenCode(await run(marked))?.code).toBe(code);
  });
});

describe('unmarked images', () => {
  it.each([cards[0]!, cards[1]!])(
    'yield no code for %s card %i',
    (_kind, _seed, base) => {
      expect(readHiddenCode(base)).toBeNull();
    },
  );
});
