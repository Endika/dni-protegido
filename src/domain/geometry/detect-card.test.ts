import { describe, expect, it } from 'vitest';
import { cornerError } from '../../../tests/support/quad-error';
import {
  plainBackground,
  renderScene,
  type BackgroundKind,
  type Placement,
} from '../../../tests/support/scenes';
import { TRUSTED_CONFIDENCE, detectCards, uprightOrder } from './detect-card';
import type { Quad } from './quad';

const card = (over: Partial<Placement> = {}): Placement => ({
  seed: 3,
  tint: 'pink',
  share: 0.45,
  rotation: 8,
  perspective: [6, -4],
  at: [0.5, 0.5],
  ...over,
});

const scene = (
  w: number,
  h: number,
  cards: Placement[],
  background: BackgroundKind = 'wood',
) => renderScene({ w, h, background, seed: 5, cards });

describe('detectCards', () => {
  it('finds one tilted card, trusted, within 2 % of the diagonal', () => {
    const s = scene(800, 600, [card()]);
    const found = detectCards(s.raster);
    expect(found).toHaveLength(1);
    expect(found[0]!.confidence).toBeGreaterThanOrEqual(TRUSTED_CONFIDENCE);
    expect(cornerError(found[0]!.quad, s.truth[0]!, 800, 600)).toBeLessThan(
      0.02,
    );
  });

  it('answers in source pixels whatever the working size', () => {
    const small = detectCards(scene(500, 375, [card()]).raster)[0]!.quad;
    const big = scene(1500, 1125, [card()]);
    const found = detectCards(big.raster)[0]!.quad;
    expect(cornerError(found, big.truth[0]!, 1500, 1125)).toBeLessThan(0.02);
    expect(found[0]!.x).toBeGreaterThan(3 * small[0].x * 0.9);
  });

  it('finds both cards on a page, best first, each side by side', () => {
    const left = card({
      at: [0.27, 0.2],
      share: 0.075,
      rotation: 1,
      perspective: [0, 0],
      tint: 'pink',
      shadow: 0.07,
    });
    const right = card({
      at: [0.73, 0.2],
      share: 0.075,
      rotation: -1,
      perspective: [0, 0],
      tint: 'blue',
      shadow: 0.07,
    });
    const s = scene(827, 1170, [left, right], 'paper');
    const found = detectCards(s.raster);
    expect(found).toHaveLength(2);
    expect(found[0]!.confidence).toBeGreaterThanOrEqual(found[1]!.confidence);
    for (const truth of s.truth) {
      const best = Math.min(
        ...found.map((d) => cornerError(d.quad, truth, 827, 1170)),
      );
      expect(best).toBeLessThan(0.02);
    }
  });

  it('turns a card lying on its side so its top faces left', () => {
    const s = scene(
      900,
      1200,
      [card({ rotation: -90, perspective: [0, 0] })],
      'cloth',
    );
    const [d] = detectCards(s.raster);
    expect(cornerError(d!.quad, s.truth[0]!, 900, 1200)).toBeLessThan(0.02);
    expect(d!.quad[0].y).toBeGreaterThan(d!.quad[1].y);
  });

  it('finds nothing on an empty background, a flat page or noise', () => {
    for (const kind of ['black', 'paper', 'wood', 'cloth'] as const)
      expect(detectCards(plainBackground(640, 480, kind, 1))).toEqual([]);
  });

  it('ignores a rectangle that is not card-shaped', () => {
    const r = plainBackground(800, 600, 'table', 2);
    for (let y = 100; y < 500; y++)
      for (let x = 200; x < 600; x++)
        r.data.set([200, 40, 40, 255], (y * 800 + x) * 4);
    expect(detectCards(r)).toEqual([]);
  });
});

describe('uprightOrder', () => {
  const upright: Quad = [
    { x: 10, y: 20 },
    { x: 110, y: 10 },
    { x: 115, y: 70 },
    { x: 15, y: 80 },
  ];
  const turned = (q: Quad, by: number) =>
    [0, 1, 2, 3].map((k) => q[(k + by) % 4]!) as unknown as Quad;

  it.each([0, 1, 2, 3])(
    'starts a tilted card at its top-left from any corner (%i)',
    (by) => {
      expect(uprightOrder(turned(upright, by))).toEqual(upright);
    },
  );

  it('puts the left long side first for a card lying on its side', () => {
    const lying: Quad = [
      { x: 20, y: 110 },
      { x: 10, y: 10 },
      { x: 70, y: 15 },
      { x: 80, y: 115 },
    ];
    for (let by = 0; by < 4; by++)
      expect(uprightOrder(turned(lying, by))).toEqual(lying);
  });
});
