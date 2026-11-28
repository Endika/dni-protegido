import { describe, expect, it } from 'vitest';
import type { Box, Rect } from '../masking/boxes';
import { templateFor } from '../masking/templates';
import {
  adjustBoxes,
  isMrzText,
  overlaps,
  toLines,
  type OcrWord,
} from './match';

const w = (
  text: string,
  x: number,
  y: number,
  ww = 0.05,
  h = 0.03,
): OcrWord => ({
  text,
  bbox: { x, y, w: ww, h },
});

const front = templateFor('dni4', 'front');
const back = templateFor('dni4', 'back');
const rectOf = (boxes: readonly Box[], id: string): Rect =>
  boxes.find((b) => b.id === id)!.rect;

const expectRect = (actual: Rect, expected: Rect): void => {
  expect(actual.x).toBeCloseTo(expected.x, 6);
  expect(actual.y).toBeCloseTo(expected.y, 6);
  expect(actual.w).toBeCloseTo(expected.w, 6);
  expect(actual.h).toBeCloseTo(expected.h, 6);
};

describe('adjustBoxes', () => {
  it('returns the boxes unchanged for empty input', () => {
    expect(adjustBoxes(front, [])).toEqual(front);
  });

  it('ignores unrelated words', () => {
    const words = [
      w('APELLIDOS', 0.4, 0.3),
      w('1234567', 0.5, 0.5),
      w('12', 0.9, 0.9),
    ];
    const out = adjustBoxes(front, words);
    out.forEach((b, i) => expect(b).toBe(front[i]));
  });

  it('grows the CAN box to the word plus margin, keeping the template', () => {
    const out = adjustBoxes(front, [w('123456', 0.9, 0.87, 0.08, 0.04)]);
    expectRect(rectOf(out, 'can'), { x: 0.775, y: 0.815, w: 0.225, h: 0.115 });
  });

  it('grows the MRZ box to cover the template and the detected lines, clamped', () => {
    const out = adjustBoxes(back, [
      w('IDESPCAB123456<<<<<<<<<<<<<<<', 0.06, 0.62, 0.88, 0.05),
      w('9906236M3106229ESP<<<<<<<<<<<8', 0.06, 0.78, 0.9, 0.05),
    ]);
    expectRect(rectOf(out, 'mrz'), { x: 0.04, y: 0.6, w: 0.94, h: 0.297 });
  });

  it('joins the three words of a date into one line and moves the date box', () => {
    const out = adjustBoxes(front, [
      w('02', 0.4, 0.62, 0.03),
      w('06', 0.45, 0.621, 0.03),
      w('2021', 0.5, 0.619, 0.06),
    ]);
    expectRect(rectOf(out, 'issueDate'), {
      x: 0.38,
      y: 0.599,
      w: 0.2,
      h: 0.072,
    });
    expect(rectOf(out, 'expiryDate')).toEqual(rectOf(front, 'expiryDate'));
  });

  it('assigns issue and expiry dates sharing one printed line', () => {
    const out = adjustBoxes(front, [
      w('02', 0.4, 0.62, 0.03),
      w('06', 0.45, 0.62, 0.03),
      w('2021', 0.5, 0.62, 0.06),
      w('02', 0.6, 0.62, 0.03),
      w('06', 0.65, 0.62, 0.03),
      w('2031', 0.7, 0.62, 0.06),
    ]);
    expect(rectOf(out, 'issueDate').x).toBeCloseTo(0.38, 6);
    expect(rectOf(out, 'expiryDate').x).toBeCloseTo(0.58, 6);
  });

  it('grows the birth date box over its printed date and leaves it switched off', () => {
    const out = adjustBoxes(front, [
      w('01', 0.78, 0.53, 0.03),
      w('01', 0.83, 0.53, 0.03),
      w('1980', 0.88, 0.53, 0.07),
    ]);
    const box = out.find((b) => b.id === 'birthDate')!;
    expect(box.on).toBe(false);
    expect(box.rect.x).toBeLessThanOrEqual(0.76);
    expect(box.rect.x + box.rect.w).toBeGreaterThanOrEqual(0.97);
    expect(rectOf(out, 'expiryDate')).toEqual(rectOf(front, 'expiryDate'));
  });

  it('does not move the CAN for the ghost issue date', () => {
    const out = adjustBoxes(front, [w('020621', 0.82, 0.67, 0.12, 0.04)]);
    expect(rectOf(out, 'can')).toEqual(rectOf(front, 'can'));
    expectRect(rectOf(out, 'issueDate-ghost'), {
      x: 0.8,
      y: 0.65,
      w: 0.16,
      h: 0.08,
    });
  });

  it('hands a six-digit word to the CAN or to the ghost issue date by where its centre is', () => {
    /** [x, y, w, h, text], then whether the CAN and the ghost box take the word. */
    for (const [name, x, y, ww, h, text, can, ghost] of [
      [
        'centred on the left edge of the band',
        0.599,
        0.78,
        0.102,
        0.03,
        '123456',
        true,
        false,
      ],
      [
        'centred just left of the band',
        0.6,
        0.78,
        0.098,
        0.03,
        '123456',
        false,
        false,
      ],
      [
        'out of reach of the CAN box',
        0.65,
        0.8,
        0.04,
        0.03,
        '123456',
        false,
        false,
      ],
      [
        'centred on the CAN row, with spaces',
        0.9,
        0.73,
        0.08,
        0.04,
        ' 123456 ',
        true,
        false,
      ],
      [
        'centred just above the CAN row',
        0.9,
        0.73,
        0.08,
        0.038,
        '123456',
        false,
        true,
      ],
      [
        'centred on the top of the ghost band',
        0.9,
        0.59,
        0.08,
        0.02,
        '123456',
        false,
        true,
      ],
      [
        'centred just above the ghost band',
        0.9,
        0.58,
        0.08,
        0.02,
        '123456',
        false,
        false,
      ],
      [
        'below the reach of the CAN box',
        0.9,
        0.985,
        0.08,
        0.01,
        '123456',
        false,
        false,
      ],
      ['seven digits', 0.9, 0.85, 0.08, 0.04, '1234567', false, false],
    ] as const) {
      const out = adjustBoxes(front, [w(text, x, y, ww, h)]);
      expect(
        [
          rectOf(out, 'can') !== rectOf(front, 'can'),
          rectOf(out, 'issueDate-ghost') !== rectOf(front, 'issueDate-ghost'),
        ],
        name,
      ).toEqual([can, ghost]);
    }
  });

  it('takes the nearest of two candidates for the CAN, whatever their order', () => {
    const out = adjustBoxes(front, [
      w('123456', 0.599, 0.78, 0.102, 0.03),
      w('654321', 0.9, 0.85, 0.08, 0.04),
    ]);
    expectRect(rectOf(out, 'can'), { x: 0.775, y: 0.815, w: 0.225, h: 0.095 });
  });

  const L1 = 'IDESPCAA000000499999999R<<<<<<';
  const L2 = '9906236M3106229ESP<<<<<<<<<<<8';
  const L3 = 'GARCIA<<JUAN<MARIA<<<<<<<<<<<<';
  const L3_LONG = 'GARCIA<LOPEZ<<MARIA<DEL<CARMEN';
  const lineWords = (texts: readonly string[]): OcrWord[] =>
    texts.map((t, i) => w(t, 0.07, 0.69 + i * 0.07, 0.86, 0.045));
  const covers = (outer: Rect, inner: Rect): boolean =>
    outer.x <= inner.x + 1e-9 &&
    outer.y <= inner.y + 1e-9 &&
    outer.x + outer.w >= inner.x + inner.w - 1e-9 &&
    outer.y + outer.h >= inner.y + inner.h - 1e-9;

  const MRZ_GROWN = { x: 0.05, y: 0.667, w: 0.9, h: 0.23 };

  it('covers the MRZ box and its printed lines however the lines were read', () => {
    for (const texts of [
      [L1, L2, L3],
      ['IDESPCAA000000499999999RK<<<<<', L2, L3],
      [L1, L2, L3_LONG],
      ['9906236M3106229ESP«««««««««8'],
      ['ABCDEFGHIJKLMNOPQRSTUVWX<<<<<<'],
    ]) {
      const out = adjustBoxes(back, lineWords(texts));
      expectRect(rectOf(out, 'mrz'), MRZ_GROWN);
    }
    const split = adjustBoxes(back, [
      w('9906236M3106229', 0.07, 0.77, 0.4, 0.045),
      w('ESP<<<<<<<<<<<8', 0.5, 0.77, 0.43, 0.045),
    ]);
    expectRect(rectOf(split, 'mrz'), MRZ_GROWN);
  });

  it('leaves the MRZ box alone for a candidate that is no MRZ line', () => {
    for (const text of [
      'IDESP<<<<<<<<<<<<<<<<<<<',
      'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123',
      'ABCDEFGHIJKLMNOPQRSTUVWXY<<<<<',
      'apellidos nombre direccion calle',
      `x${L2}`,
      `${L2}x`,
    ]) {
      expect(adjustBoxes(back, [w(text, 0.1, 0.7, 0.8, 0.05)]), text).toEqual(
        back,
      );
    }
  });

  const date = (x: number, y = 0.62): OcrWord[] => [
    w('02', x, y, 0.03),
    w('06', x + 0.05, y, 0.03),
    w('1990', x + 0.1, y, 0.06),
  ];

  it('reads a date printed after other words of its line', () => {
    const exp = rectOf(front, 'expiryDate');
    const out = adjustBoxes(front, [
      w('VALIDEZ', exp.x - 0.15, exp.y + 0.005, 0.08),
      ...date(exp.x),
    ]);
    expect(rectOf(out, 'expiryDate')).not.toEqual(exp);
  });

  it('does not read a number that only contains a date', () => {
    const exp = rectOf(front, 'expiryDate');
    for (const texts of [
      ['102', '06', '1990'],
      ['02', '06', '19901'],
    ]) {
      const words = texts.map((t, i) =>
        w(t, exp.x + i * 0.05, exp.y + 0.005, 0.04),
      );
      expect(adjustBoxes(front, words), texts.join(' ')).toEqual(front);
    }
  });

  it('pairs a date exactly 0.08 from the box centre', () => {
    const box = {
      id: 'expiryDate',
      zone: 'expiryDate' as const,
      rect: { x: 0, y: 0.5, w: 0, h: 0.0625 },
      on: true,
    };
    const out = adjustBoxes([box], [w('02 06 1990', 0, 0.5, 0.16, 0.0625)]);
    expect(out[0]!.rect).not.toEqual(box.rect);
  });

  it('gives each of two close boxes its own date', () => {
    const dnie2 = templateFor('dnie2', 'front');
    const printed = (x: number, y: number): OcrWord =>
      w('02 06 1990', x, y, 0.16);
    const onExpiry = printed(0.3125, 0.6325);
    const between = printed(0.315, 0.558);
    for (const words of [[between, onExpiry], [between]]) {
      const out = adjustBoxes(dnie2, words);
      expectRect(rectOf(out, 'expiryDate'), rectOf(dnie2, 'expiryDate'));
      expect(covers(rectOf(out, 'birthDate'), between.bbox)).toBe(true);
    }
  });

  it('never moves the dni3 issue date, whose field is the ghost number', () => {
    const dni3 = templateFor('dni3', 'front');
    const t = rectOf(dni3, 'issueDate');
    const out = adjustBoxes(dni3, date(t.x, t.y + 0.01));
    expect(rectOf(out, 'issueDate')).toEqual(t);
  });

  it('does not move the dni3 expiry date for a date far away', () => {
    const dni3 = templateFor('dni3', 'front');
    const out = adjustBoxes(dni3, date(0.1, 0.3));
    expect(out).toEqual(dni3);
  });

  it('every moved date box still covers its template', () => {
    const exp = rectOf(front, 'expiryDate');
    const out = adjustBoxes(front, [
      w('02', exp.x + 0.03, exp.y + 0.04, 0.03),
      w('06', exp.x + 0.08, exp.y + 0.04, 0.03),
      w('2031', exp.x + 0.13, exp.y + 0.04, 0.06),
    ]);
    expect(rectOf(out, 'expiryDate')).not.toEqual(exp);
    expect(covers(rectOf(out, 'expiryDate'), exp)).toBe(true);
  });

  it('never turns a box on and keeps off boxes off', () => {
    const boxes = front.map((b) => ({ ...b, on: false }));
    const out = adjustBoxes(boxes, [w('123456', 0.8, 0.84)]);
    expect(out.every((b) => !b.on)).toBe(true);
  });
});

describe('toLines', () => {
  const texts = (words: readonly OcrWord[]) =>
    toLines(words).map((l) => l.words.map((x) => x.text));
  const at = (text: string, x: number, y: number, h = 0.25): OcrWord =>
    w(text, x, y, 0.1, h);

  it('orders the lines top to bottom and the words of a line left to right', () => {
    expect(
      texts([
        at('B2', 0.5, 0.6, 0.05),
        at('T2', 0.5, 0.1, 0.05),
        at('M1', 0.1, 0.3, 0.05),
        at('B1', 0.1, 0.6, 0.05),
        at('T1', 0.1, 0.1, 0.05),
        at('M2', 0.5, 0.3, 0.05),
      ]),
    ).toEqual([
      ['T1', 'T2'],
      ['M1', 'M2'],
      ['B1', 'B2'],
    ]);
  });

  it('joins words that overlap by more than half the shorter one', () => {
    expect(toLines([at('A', 0, 0.25), at('B', 0.2, 0.3)])).toHaveLength(1);
    expect(toLines([at('A', 0, 0.25), at('B', 0.2, 0.375)])).toHaveLength(2);
    expect(
      toLines([at('TALL', 0, 0, 0.1), w('in', 0.2, 0.04, 0.05, 0.02)]),
    ).toHaveLength(1);
  });
});

describe('overlaps and isMrzText', () => {
  it('tells rects that cross from rects that only touch', () => {
    const square = { x: 0.25, y: 0.25, w: 0.25, h: 0.25 };
    for (const [name, other, expected] of [
      ['cross', { x: 0.375, y: 0.375, w: 0.25, h: 0.25 }, true],
      ['touch on the right', { x: 0.5, y: 0.25, w: 0.25, h: 0.25 }, false],
      ['touch on the left', { x: 0, y: 0.25, w: 0.25, h: 0.25 }, false],
      ['touch below', { x: 0.25, y: 0.5, w: 0.25, h: 0.25 }, false],
      ['touch above', { x: 0.25, y: 0, w: 0.25, h: 0.25 }, false],
    ] as const) {
      expect(overlaps(square, other), name).toBe(expected);
      expect(overlaps(other, square), name).toBe(expected);
    }
  });

  it('takes a text of at least 25 letters, digits and fillers, with a filler, for an MRZ line', () => {
    for (const [text, expected] of [
      ['IDESPCAA0000049999999R<<<<<<', true],
      ['idespcaa0000049999999r<<<<<<', true],
      ['IDESP BAA 000431 <<<<<<<<<<<<<<. ', true],
      ['ABCDEFGHIJKLMNOPQRSTUVW<<', true],
      ['ABCDEFGHIJKLMNOPQRSTUV<<', false],
      ['ABCDEFGHIJKLMNOPQRSTUVWXYZ0123', false],
      ['A<..B', false],
    ] as const) {
      expect(isMrzText(text), text).toBe(expected);
    }
  });
});

describe('adjustBoxes on a passport data page', () => {
  const page = templateFor('passport', 'front');

  it('widens the printed issue and expiry dates, which a passport prints in full', () => {
    const words = [
      w('01', 0.25, 0.47),
      w('01', 0.3, 0.47),
      w('2014', 0.34, 0.47, 0.12),
      w('01', 0.74, 0.47),
      w('01', 0.79, 0.47),
      w('2025', 0.84, 0.47, 0.15),
    ];
    const grown = adjustBoxes(page, words, true);
    expect(rectOf(grown, 'issueDate').x).toBeLessThan(
      rectOf(page, 'issueDate').x,
    );
    expect(rectOf(grown, 'expiryDate').y).toBeLessThan(
      rectOf(page, 'expiryDate').y,
    );
  });

  it('widens the box under the authority code over a 6-digit number printed a little lower, and leaves a far one alone', () => {
    const near = adjustBoxes(page, [w('123456', 0.86, 0.69, 0.12)], true);
    expect(rectOf(near, 'authority-number').h).toBeGreaterThan(
      rectOf(page, 'authority-number').h,
    );
    const far = adjustBoxes(page, [w('123456', 0.86, 0.3, 0.12)], true);
    expect(far).toEqual(page);
  });

  it('keeps every box where it was when nothing printed is read, and never shrinks one', () => {
    expect(adjustBoxes(page, [], true)).toEqual(page);
    const grown = adjustBoxes(
      page,
      [w('P<ESPESPANOLA<ESPANOLA<<CARMEN<<<<<<<<<<<<<<<', 0.03, 0.8, 0.9)],
      true,
    );
    for (const b of page) {
      const g = rectOf(grown, b.id);
      expect(g.w).toBeGreaterThanOrEqual(b.rect.w - 1e-9);
      expect(g.h).toBeGreaterThanOrEqual(b.rect.h - 1e-9);
    }
  });
});
