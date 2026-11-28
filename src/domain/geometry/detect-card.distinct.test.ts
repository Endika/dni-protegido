import { describe, expect, it } from 'vitest';
import { distinct, type Detection } from './detect-card';
import type { Quad } from './quad';

const box = (x: number, y: number, w: number, h: number): Quad => [
  { x, y },
  { x: x + w, y },
  { x: x + w, y: y + h },
  { x, y: y + h },
];
const found = (quad: Quad, confidence: number): Detection => ({
  quad,
  confidence,
});

const card = box(100, 100, 856, 540);
const photo = box(130, 250, 300, 360);
const neighbour = box(1000, 100, 856, 540);

describe('distinct', () => {
  it('keeps a trusted card over a better shape inside it', () => {
    expect(distinct([found(photo, 0.68), found(card, 0.64)])).toEqual([
      found(card, 0.64),
    ]);
  });

  it('keeps the inner shape when the one holding it is not trusted', () => {
    expect(distinct([found(photo, 0.68), found(card, 0.55)])).toEqual([
      found(photo, 0.68),
    ]);
  });

  it('drops a shape inside a better card', () => {
    expect(distinct([found(card, 0.9), found(photo, 0.7)])).toEqual([
      found(card, 0.9),
    ]);
  });

  it('keeps two cards side by side', () => {
    expect(distinct([found(card, 0.9), found(neighbour, 0.8)])).toHaveLength(2);
  });
});
