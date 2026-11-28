import { describe, expect, it } from 'vitest';
import { ID1_ASPECT } from './detect/aspect';
import type { Working } from './detect/image';
import { sideSupport } from './detect/support';
import { scoreQuad } from './detect-card';
import type { Quad } from './quad';

const W = 400;
const H = 300;

/** A bright card on a dark ground; `gap` removes the top edge between those two x values, `blind` removes the whole left edge. */
function scene(
  card: readonly [number, number, number, number],
  options: { gap?: readonly [number, number]; blind?: boolean } = {},
): Working {
  const [x0, y0, x1, y1] = card;
  const rgb = new Float32Array(W * H * 3).fill(40);
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      const notch =
        options.gap && y < y0 + 8 && x >= options.gap[0] && x < options.gap[1];
      const blind = options.blind && x < x0 + 8;
      rgb.fill(notch || blind ? 40 : 230, (y * W + x) * 3, (y * W + x) * 3 + 3);
    }
  return { w: W, h: H, rgb, scale: 1 };
}

const box = (x0: number, y0: number, x1: number, y1: number): Quad => [
  { x: x0 - 0.5, y: y0 - 0.5 },
  { x: x1 - 0.5, y: y0 - 0.5 },
  { x: x1 - 0.5, y: y1 - 0.5 },
  { x: x0 - 0.5, y: y1 - 0.5 },
];

const sizeTerm = (area: number) => 0.85 + 0.15 * Math.sqrt(area);
const fitTerm = (ratio: number, tolerance = 0.12) =>
  Math.max(
    0,
    1 - 0.9 * (Math.abs(ratio - ID1_ASPECT) / ID1_ASPECT / tolerance) ** 2,
  );

describe('scoreQuad', () => {
  it('is only the size term for a perfect ID-1 card', () => {
    const w = 238;
    const h = Math.round(w / ID1_ASPECT);
    const q = box(80, 60, 80 + w, 60 + h);
    const area = ((q[1].x - q[0].x) * (q[2].y - q[1].y)) / (W * H);
    const { confidence } = scoreQuad(q, scene([80, 60, 80 + w, 60 + h]));
    expect(confidence).toBeCloseTo(fitTerm(w / h) * sizeTerm(area), 3);
    expect(confidence).toBeGreaterThan(0.9);
  });

  it.each([
    [0.1, 0.85 + 0.15 * Math.sqrt(0.1)],
    [0.25, 0.85 + 0.15 * 0.5],
    [1, 1],
  ])(
    'gives the size term 0.85 + 0.15·√area for %f of the image',
    (area, expected) => {
      expect(sizeTerm(area)).toBeCloseTo(expected, 12);
    },
  );

  it('a bigger card scores a little higher than an equal smaller one', () => {
    const small = scoreQuad(
      box(150, 100, 250, 163),
      scene([150, 100, 250, 163]),
    );
    const big = scoreQuad(box(40, 30, 360, 232), scene([40, 30, 360, 232]));
    expect(big.confidence).toBeGreaterThan(small.confidence);
  });

  it.each([
    ['1.585', 1.585],
    ['1.7 (off by 7 %)', 1.7],
    ['1.414 (an A4 sheet)', 1.414],
    ['2.0', 2.0],
  ])('scales by the aspect fit for a card of %s', (_name, ratio) => {
    const w = 240;
    const h = Math.round(w / ratio);
    const q = box(80, 60, 80 + w, 60 + h);
    const s = scene([80, 60, 80 + w, 60 + h]);
    const real = (q[1].x - q[0].x) / (q[2].y - q[1].y);
    const area = ((q[1].x - q[0].x) * (q[2].y - q[1].y)) / (W * H);
    expect(scoreQuad(q, s).confidence).toBeCloseTo(
      fitTerm(real) * sizeTerm(area),
      3,
    );
  });

  it('loses 2 points of confidence factor per share of gap beyond 4 %', () => {
    const base = box(80, 60, 320, 211);
    const whole = scoreQuad(base, scene([80, 60, 320, 211]));
    const holed = scene([80, 60, 320, 211], { gap: [140, 200] });
    const support = sideSupport(holed, base);
    const solid = Math.max(0, 1 - 2 * Math.max(0, support.gap - 0.04));
    expect(support.gap).toBeGreaterThan(0.1);
    expect(solid).toBeLessThan(1);
    const evidence = 0.5 * support.weakest + 0.5 * support.mean;
    expect(scoreQuad(base, holed).confidence).toBeCloseTo(
      evidence * solid * fitTerm(240 / 151) * sizeTerm((240 * 151) / (W * H)),
      3,
    );
    expect(scoreQuad(base, holed).confidence).toBeLessThan(whole.confidence);
  });

  it('forgives a gap of up to 4 % of a side', () => {
    const base = box(80, 60, 320, 211);
    const tiny = scene([80, 60, 320, 211], { gap: [150, 156] });
    expect(sideSupport(tiny, base).gap).toBeLessThanOrEqual(0.04);
    const evidence = (s: ReturnType<typeof sideSupport>) =>
      0.5 * s.weakest + 0.5 * s.mean;
    expect(scoreQuad(base, tiny).confidence).toBeCloseTo(
      evidence(sideSupport(tiny, base)) *
        fitTerm(240 / 151) *
        sizeTerm((240 * 151) / (W * H)),
      3,
    );
  });

  it('is zero when one side has no edge at all', () => {
    const base = box(80, 60, 320, 211);
    expect(
      scoreQuad(base, scene([80, 60, 320, 211], { blind: true })).confidence,
    ).toBe(0);
  });

  it('is zero on flat ground', () => {
    const flat: Working = {
      w: W,
      h: H,
      rgb: new Float32Array(W * H * 3).fill(40),
      scale: 1,
    };
    expect(scoreQuad(box(80, 60, 320, 211), flat).confidence).toBe(0);
  });
});
