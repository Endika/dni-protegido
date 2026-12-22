import { describe, expect, it } from 'vitest';
import { initialFraming, needsCheck } from '../../src/domain/geometry/framing';
import { darkTable, flatbed } from '../support/passport-scans';
import type { SpreadSpec } from '../support/passport-sheet';

describe('a glare over the MRZ of one passport of the A4 sheet', () => {
  for (const glare of [0.08, 0.15])
    for (const onTable of [false, true])
      it(`${Math.round(glare * 100)} % of the page width, ${onTable ? 'on a dark table' : 'flatbed'}: both pages are still offered`, async () => {
        const { sheet, found } = await (onTable ? darkTable : flatbed)([
          { dataLeft: false, skew: 1.1, at: [1250, 880], glare },
          { dataLeft: true, skew: -0.8, at: [1226, 2620] },
        ]);
        expect(found).toHaveLength(2);
        expect(
          initialFraming(sheet.raster.w, sheet.raster.h, found, 'passport')
            .kind,
        ).toBe('choose');
      }, 60_000);

  const lost: readonly [string, Partial<SpreadSpec>, boolean][] = [
    ['20 % glare, flatbed', { glare: 0.2 }, false],
    ['70 % glare, flatbed', { glare: 0.7 }, false],
    ['40 % glare, flatbed', { glare: 0.4 }, false],
    ['a blur of radius 10 (sigma 5), flatbed', { blur: 5 }, false],
    ['20 % glare, dark table', { glare: 0.2 }, true],
  ];
  for (const [label, extra, onTable] of lost)
    it(`${label}: a page that cannot be read never leaves the other one framed without a question`, async () => {
      const { sheet, found } = await (onTable ? darkTable : flatbed)([
        { dataLeft: false, skew: 1.1, at: [1250, 880], ...extra },
        { dataLeft: true, skew: -0.8, at: [1226, 2620] },
      ]);
      expect(found.length).toBeGreaterThan(0);
      expect(found.every((d) => d.rough)).toBe(true);
      const framing = initialFraming(
        sheet.raster.w,
        sheet.raster.h,
        found,
        'passport',
      );
      expect(needsCheck(framing)).toBe(true);
    }, 90_000);
});
