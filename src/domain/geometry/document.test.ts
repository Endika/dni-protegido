import { describe, expect, it } from 'vitest';
import {
  aspectOf,
  ID1_ASPECT,
  PASSPORT_ASPECT,
  shapeOf,
  type DocKind,
} from './document';

describe('document shapes', () => {
  const cases: [DocKind, number, number, boolean][] = [
    ['dni', ID1_ASPECT, 0.12, false],
    ['passport', PASSPORT_ASPECT, 0.08, true],
  ];
  it.each(cases)('%s', (kind, aspect, tolerance, bookletSeam) => {
    expect(aspectOf(kind)).toBe(aspect);
    expect(shapeOf(kind)).toEqual({ aspect, tolerance, bookletSeam });
  });
});
