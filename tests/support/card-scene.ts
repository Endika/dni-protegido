import { expect } from 'vitest';
import {
  TRUSTED_CONFIDENCE,
  detectCards,
} from '../../src/domain/geometry/detect-card';
import { cornerError } from './quad-error';
import type { Case } from './scene-set';

export const TOLERANCE = 0.02;

export function expectEveryCard(c: Case) {
  const { raster, truth } = c.build();
  const found = detectCards(raster);
  for (const quad of truth) {
    const errors = found.map((d) =>
      cornerError(d.quad, quad, raster.w, raster.h, c.anyTurn),
    );
    const best = errors.indexOf(Math.min(...errors));
    expect(errors[best]).toBeLessThan(TOLERANCE);
    expect(found[best]!.confidence).toBeGreaterThanOrEqual(TRUSTED_CONFIDENCE);
  }
  expect(found.filter((d) => d.confidence >= TRUSTED_CONFIDENCE)).toHaveLength(
    truth.length,
  );
}
