import { describe, expect, it } from 'vitest';
import { renderScene } from '../../../../tests/support/scenes';
import type { Quad } from '../quad';
import { ID1_ASPECT, rectifiedAspect, rectifiedRatio } from './aspect';

const view = (
  yaw: number,
  pitch: number,
  rotation = 0,
  at: [number, number] = [0.5, 0.5],
) => {
  const scene = renderScene({
    w: 320,
    h: 240,
    background: 'black',
    seed: 1,
    cards: [
      {
        seed: 1,
        tint: 'none',
        share: 0.4,
        rotation,
        perspective: [yaw, pitch],
        at,
      },
    ],
  });
  return scene.truth[0]!;
};

describe('rectifiedAspect', () => {
  it('reads the plain side ratio of a frontal rectangle', () => {
    const q: Quad = [
      { x: 10, y: 10 },
      { x: 310, y: 10 },
      { x: 310, y: 200 },
      { x: 10, y: 200 },
    ];
    expect(rectifiedAspect(q, 320, 240)).toBeCloseTo(300 / 190, 6);
  });

  it.each([
    [0, 0],
    [12, 0],
    [0, 12],
    [-10, 8],
    [14, -9],
  ])('recovers the card aspect through yaw %i° and pitch %i°', (yaw, pitch) => {
    expect(rectifiedAspect(view(yaw, pitch, 7), 320, 240)).toBeCloseTo(
      ID1_ASPECT,
      1,
    );
  });

  it('assumes a phone camera when the card is pitched straight towards it', () => {
    const scene = renderScene({
      w: 320,
      h: 240,
      background: 'black',
      seed: 1,
      focal: 0.8,
      cards: [
        {
          seed: 1,
          tint: 'none',
          share: 0.3,
          rotation: 0,
          perspective: [0, 34],
          at: [0.5, 0.5],
        },
      ],
    });
    expect(rectifiedAspect(scene.truth[0]!, 320, 240)).toBeCloseTo(
      ID1_ASPECT,
      2,
    );
  });

  it('recovers it for a card far from the image centre', () => {
    const q = view(10, 6, -4, [0.3, 0.35]);
    expect(rectifiedAspect(q, 320, 240)).toBeGreaterThan(1.5);
    expect(rectifiedAspect(q, 320, 240)).toBeLessThan(1.67);
  });

  it('reads a card on its side as the inverse', () => {
    const [a, b, c, d] = view(0, 0, 90);
    const q: Quad = [b, c, d, a];
    expect(rectifiedAspect(q, 320, 240)).toBeCloseTo(1 / ID1_ASPECT, 1);
    expect(rectifiedRatio(q, 320, 240)).toBeCloseTo(ID1_ASPECT, 1);
  });
});
