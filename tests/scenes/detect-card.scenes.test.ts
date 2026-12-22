import { describe, expect, it } from 'vitest';
import { detectCards } from '../../src/domain/geometry/detect-card';
import { initialFraming } from '../../src/domain/geometry/framing';
import { TOLERANCE, expectEveryCard } from '../support/card-scene';
import { CASES } from '../support/scene-set';
import { cornerError } from '../support/quad-error';

describe('card scenes', () => {
  for (const c of CASES.filter(
    (x) => x.kind !== 'photo' && x.kind !== 'free' && x.kind !== 'cropped',
  )) {
    it(`${c.name}: every card within 2 % of the diagonal, and trusted`, () =>
      expectEveryCard(c));
  }

  for (const c of CASES.filter((x) => x.kind === 'cropped')) {
    it(`${c.name}: the corners end up on the card`, () => {
      const { raster, truth } = c.build();
      const framing = initialFraming(raster.w, raster.h, detectCards(raster));
      expect(framing.kind).not.toBe('manual');
      expect(
        cornerError(framing.quad, truth[0]!, raster.w, raster.h),
      ).toBeLessThan(TOLERANCE);
    });
  }

  for (const c of CASES.filter((x) => x.kind === 'free')) {
    it(`${c.name}: nothing is detected`, () => {
      expect(detectCards(c.build().raster)).toEqual([]);
    });
  }
});
