import { describe, expect, it } from 'vitest';
import { TRUSTED_CONFIDENCE, type Detection } from './detect-card';
import {
  centreOf,
  edgesQuad,
  initialFraming,
  insetQuad,
  needsCheck,
} from './framing';
import type { Quad } from './quad';

const rect = (x0: number, y0: number, x1: number, y1: number): Quad => [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
];
const found = (quad: Quad, confidence = 0.9): Detection => ({
  quad,
  confidence,
});

describe('initialFraming', () => {
  it('uses the one card found', () => {
    const quad = rect(200, 150, 800, 530);
    expect(initialFraming(1000, 700, [found(quad)])).toEqual({
      kind: 'detected',
      quad,
      candidates: [found(quad)],
    });
    const rough: Detection = { ...found(quad), rough: true };
    expect(initialFraming(1000, 700, [rough])).toEqual({
      kind: 'detected',
      quad,
      candidates: [rough],
      rough: true,
    });
  });

  it('offers every trusted card when there are several, in reading order', () => {
    const a = found(rect(50, 50, 450, 300), TRUSTED_CONFIDENCE);
    const b = found(rect(500, 50, 900, 300), 0.9);
    const weak = found(rect(50, 400, 450, 650), TRUSTED_CONFIDENCE - 0.01);
    const framing = initialFraming(1000, 700, [b, a, weak]);
    expect(framing.kind).toBe('choose');
    expect(framing.quad).toBe(a.quad);
    expect(framing.candidates).toEqual([a, b]);
  });

  it('ignores a detection the detector does not trust', () => {
    const weak = found(rect(50, 50, 450, 300), 0.4);
    expect(initialFraming(1000, 700, [weak]).kind).toBe('manual');
  });

  it('puts the corners on the image edges when the photo is already card-shaped', () => {
    const framing = initialFraming(1585, 1000, []);
    expect(framing).toEqual({
      kind: 'edges',
      quad: edgesQuad(1585, 1000),
      candidates: [],
    });
    expect(framing.quad).toEqual(rect(0, 0, 1585, 1000));
  });

  it('allows 5 % either way for the card shape, and no more', () => {
    expect(initialFraming(1585 * 1.049, 1000, []).kind).toBe('edges');
    expect(initialFraming(1585 * 0.951, 1000, []).kind).toBe('edges');
    expect(initialFraming(1585 * 1.06, 1000, []).kind).toBe('manual');
    expect(initialFraming(1585 * 0.94, 1000, []).kind).toBe('manual');
  });

  it('keeps the edges when the only card found is the image border', () => {
    const border = rect(10, 8, 1575, 992);
    expect(initialFraming(1585, 1000, [found(border)]).kind).toBe('edges');
    const ninetyPercent = found(rect(100, 0, 1900, 1250));
    expect(initialFraming(2000, 1250, [ninetyPercent]).kind).toBe('edges');
  });

  it('prefers a card well inside a card-shaped photo', () => {
    const inner = found(rect(300, 200, 1000, 640));
    expect(initialFraming(1585, 1000, [inner]).kind).toBe('detected');
    const fifteenPercent = found(rect(500, 300, 1100, 700));
    expect(initialFraming(1600, 1000, [fifteenPercent]).kind).toBe('detected');
  });

  it('takes a small shape inside a card-shaped photo for print on the card', () => {
    const print = found(rect(466, 735, 812, 954));
    expect(initialFraming(1712, 1080, [print]).kind).toBe('edges');
  });

  it('turns a portrait card-shaped photo so the top faces left', () => {
    expect(initialFraming(1000, 1585, []).quad).toEqual([
      { x: 0, y: 1585 },
      { x: 0, y: 0 },
      { x: 1000, y: 0 },
      { x: 1000, y: 1585 },
    ]);
  });

  it('falls back to the 10 % inset with nothing found', () => {
    const framing = initialFraming(1000, 500, []);
    expect(framing).toEqual({
      kind: 'manual',
      quad: insetQuad(1000, 500),
      candidates: [],
    });
    expect(framing.quad).toEqual(rect(100, 50, 900, 450));
  });
});

describe('reading order of several cards', () => {
  const cases: [string, [Quad, number][], number[]][] = [
    [
      'the upper row first, then left to right, whatever the confidence',
      [
        [rect(50, 400, 450, 650), 0.95],
        [rect(500, 40, 900, 290), 0.7],
        [rect(50, 50, 450, 300), 0.65],
      ],
      [2, 1, 0],
    ],
    [
      'a short card above another is a row of its own, wherever it stands',
      [
        [rect(500, 400, 900, 500), 0.9],
        [rect(50, 600, 450, 700), 0.9],
      ],
      [0, 1],
    ],
    [
      'the shorter card sets how far apart two rows are',
      [
        [rect(500, 100, 900, 200), 0.9],
        [rect(50, 100, 450, 500), 0.9],
      ],
      [0, 1],
    ],
    [
      'half the shorter height apart is already another row',
      [
        [rect(500, 100, 900, 200), 0.9],
        [rect(50, 100, 450, 300), 0.9],
      ],
      [0, 1],
    ],
  ];
  it.each(cases)('puts %s', (_name, cards, order) => {
    const all = cards.map(([quad, confidence]) => found(quad, confidence));
    const framing = initialFraming(1000, 700, all);
    expect(framing.candidates).toEqual(order.map((i) => all[i]));
    expect(framing.quad).toBe(all[order[0]!]!.quad);
  });

  it('centres a card on the mean of its corners', () => {
    expect(centreOf(rect(10, 20, 50, 60))).toEqual({ x: 30, y: 40 });
  });
});

describe('needsCheck', () => {
  const quad = rect(200, 150, 800, 530);
  const detection = found(quad);
  it.each([
    ['nothing found', initialFraming(1000, 700, []), true],
    [
      'a rough frame',
      initialFraming(1000, 700, [{ ...detection, rough: true }]),
      true,
    ],
    ['one sure card', initialFraming(1000, 700, [detection]), false],
    ['the photo edges', initialFraming(1585, 1000, []), false],
  ])('%s', (_name, framing, expected) => {
    expect(needsCheck(framing)).toBe(expected);
  });
});
