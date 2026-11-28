import { describe, expect, it } from 'vitest';
import { turnedQuad, validateQuad, type Quad } from './quad';

const rect = (x0: number, y0: number, x1: number, y1: number): Quad => [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
];

describe('validateQuad', () => {
  const swapped: Quad = [
    { x: 900, y: 100 },
    { x: 100, y: 100 },
    { x: 900, y: 700 },
    { x: 100, y: 700 },
  ];
  const concave: Quad = [
    { x: 100, y: 100 },
    { x: 900, y: 100 },
    { x: 900, y: 700 },
    { x: 800, y: 200 },
  ];
  const cases: [string, Quad, unknown][] = [
    ['normal', rect(100, 100, 900, 700), { ok: true }],
    [
      'perspective',
      [
        { x: 120, y: 90 },
        { x: 880, y: 130 },
        { x: 910, y: 700 },
        { x: 80, y: 650 },
      ],
      { ok: true },
    ],
    ['TL/TR swapped', swapped, { ok: false, reason: 'crossed' }],
    ['non-convex', concave, { ok: false, reason: 'crossed' }],
    [
      'counter-clockwise (mirrored)',
      [
        { x: 900, y: 100 },
        { x: 100, y: 100 },
        { x: 100, y: 700 },
        { x: 900, y: 700 },
      ],
      { ok: false, reason: 'crossed' },
    ],
    ['2 % area', rect(100, 100, 240, 240), { ok: false, reason: 'too-small' }],
    ['a card on a scanned page, 7 %', rect(100, 100, 400, 340), { ok: true }],
    ['exactly 3 %', rect(100, 100, 250, 300), { ok: true }],
  ];
  it.each(cases)('%s', (_n, q, expected) => {
    expect(validateQuad(q, 1000, 1000)).toEqual(expected);
  });

  it('checks crossed before too-small', () => {
    const tiny: Quad = [
      { x: 20, y: 0 },
      { x: 0, y: 0 },
      { x: 20, y: 20 },
      { x: 0, y: 20 },
    ];
    expect(validateQuad(tiny, 1000, 1000)).toEqual({
      ok: false,
      reason: 'crossed',
    });
  });

  it('rejects degenerate collinear quads as crossed', () => {
    const line: Quad = [
      { x: 0, y: 0 },
      { x: 500, y: 0 },
      { x: 1000, y: 0 },
      { x: 300, y: 0 },
    ];
    expect(validateQuad(line, 1000, 1000)).toEqual({
      ok: false,
      reason: 'crossed',
    });
  });
});

describe('turnedQuad', () => {
  const q = rect(0, 0, 10, 6);

  it('moves the corner names a quarter turn clockwise', () => {
    expect(turnedQuad(q, 1)).toEqual([q[3], q[0], q[1], q[2]]);
    expect(turnedQuad(q, 2)).toEqual([q[2], q[3], q[0], q[1]]);
    expect(turnedQuad(q, 3)).toEqual([q[1], q[2], q[3], q[0]]);
  });

  it('is the identity after four turns and undoes itself backwards', () => {
    expect(turnedQuad(q, 0)).toEqual(q);
    expect(turnedQuad(q, 4)).toEqual(q);
    expect(turnedQuad(turnedQuad(q, 1), -1)).toEqual(q);
  });
});
