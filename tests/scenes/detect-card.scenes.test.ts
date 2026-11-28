import { describe, expect, it } from 'vitest';
import {
  TRUSTED_CONFIDENCE,
  detectCards,
} from '../../src/domain/geometry/detect-card';
import { initialFraming } from '../../src/domain/geometry/framing';
import { CASES } from '../support/scene-set';
import { cornerError } from '../support/quad-error';
import { renderScene } from '../support/scenes';
import {
  SPECIMENS,
  cardBounds,
  cardFace,
  haveSpecimens,
  loadSpecimen,
  onWhitePage,
} from '../support/specimens';

const TOLERANCE = 0.02;

describe('card scenes', () => {
  for (const c of CASES.filter(
    (x) => x.kind !== 'free' && x.kind !== 'cropped',
  )) {
    it(`${c.name}: every card within 2 % of the diagonal, and trusted`, () => {
      const { raster, truth } = c.build();
      const found = detectCards(raster);
      for (const quad of truth) {
        const errors = found.map((d) =>
          cornerError(d.quad, quad, raster.w, raster.h, c.anyTurn),
        );
        const best = errors.indexOf(Math.min(...errors));
        expect(errors[best]).toBeLessThan(TOLERANCE);
        expect(found[best]!.confidence).toBeGreaterThanOrEqual(
          TRUSTED_CONFIDENCE,
        );
      }
      expect(
        found.filter((d) => d.confidence >= TRUSTED_CONFIDENCE),
      ).toHaveLength(truth.length);
    });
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

describe.skipIf(!haveSpecimens())('PRADO specimens', () => {
  it.each(SPECIMENS)(
    '%s at 300 dpi (a card 1010 px wide) on an off-white A4',
    async (name) => {
      const specimen = await loadSpecimen(name);
      const [tl, , br] = cardBounds(specimen);
      const scale = 1010 / (br.x - tl.x);
      const page = onWhitePage(
        specimen,
        { w: 2480, h: 3508 },
        { x: 300, y: 350 },
        scale,
        [250, 250, 248],
      );
      const found = detectCards(page.raster);
      expect(found).toHaveLength(1);
      expect(found[0]!.confidence).toBeGreaterThanOrEqual(TRUSTED_CONFIDENCE);
      expect(cornerError(found[0]!.quad, page.truth, 2480, 3508)).toBeLessThan(
        TOLERANCE,
      );
    },
  );

  it.each(SPECIMENS)(
    '%s, as published (black margins, or cropped to the card)',
    async (name) => {
      const raster = await loadSpecimen(name);
      const framing = initialFraming(raster.w, raster.h, detectCards(raster));
      expect(framing.kind).not.toBe('manual');
      expect(
        cornerError(framing.quad, cardBounds(raster), raster.w, raster.h),
      ).toBeLessThan(TOLERANCE);
    },
  );

  it.each<[string, number, readonly [number, number]]>([
    ['06001-350756.png', 8, [0, 35]],
    ['06001-350756.png', -18, [0, 40]],
    ['06001-350784.png', -18, [0, 35]],
    ['06001-350784.png', 8, [10, 40]],
  ])(
    '%s on a dark table at %s° and a steep angle %j',
    async (name, rotation, perspective) => {
      const scene = renderScene({
        w: 2000,
        h: 1500,
        background: 'darkwood',
        seed: 3,
        cards: [
          {
            seed: 1,
            tint: 'none',
            share: 0.3,
            rotation,
            perspective,
            at: [0.5, 0.5],
            face: await cardFace(name),
            shadow: 0.1,
          },
        ],
      });
      const found = detectCards(scene.raster);
      expect(found).toHaveLength(1);
      expect(
        cornerError(found[0]!.quad, scene.truth[0]!, 2000, 1500),
      ).toBeLessThan(TOLERANCE);
      expect(found[0]!.confidence).toBeGreaterThanOrEqual(TRUSTED_CONFIDENCE);
    },
  );

  it.each<[string, number, number]>([
    ['dnie2-front.jpg', 14, 32],
    ['dnie2-back.jpg', -9, 32],
    ['05001-226226.png', 14, 38],
    ['05001-226227.png', -9, 32],
    ['06001-350756.png', 0, 32],
    ['06001-350784.png', 14, 32],
  ])(
    '%s on a dark table at %s°, pitched %s° to a phone camera',
    async (name, rotation, pitch) => {
      const scene = renderScene({
        w: 2400,
        h: 1800,
        background: 'darkwood',
        seed: 5,
        focal: 0.8,
        cards: [
          {
            seed: 1,
            tint: 'none',
            share: 0.3,
            rotation,
            perspective: [0, pitch],
            at: [0.5, 0.5],
            face: await cardFace(name),
            shadow: 0.1,
          },
        ],
      });
      const found = detectCards(scene.raster);
      expect(found).toHaveLength(1);
      expect(
        cornerError(found[0]!.quad, scene.truth[0]!, 2400, 1800),
      ).toBeLessThan(TOLERANCE);
      expect(found[0]!.confidence).toBeGreaterThanOrEqual(TRUSTED_CONFIDENCE);
    },
  );

  it.each(SPECIMENS)('%s pasted on a white A4 page', async (name) => {
    const page = onWhitePage(
      await loadSpecimen(name),
      { w: 2480, h: 3508 },
      { x: 300, y: 350 },
      2,
    );
    const found = detectCards(page.raster);
    expect(found).toHaveLength(1);
    expect(cornerError(found[0]!.quad, page.truth, 2480, 3508)).toBeLessThan(
      TOLERANCE,
    );
  });
});
