import { describe, expect, it } from 'vitest';
import type { Rect } from '../masking/boxes';
import { templateFor } from '../masking/templates';
import { addAnchored, anchoredZones } from './anchor';
import type { OcrWord } from './match';

/** [text, x, y, w, h, confidence], as read from the PRADO specimens at 1712 × 1080. */
type Read = readonly [string, number, number, number, number, number];
const read = (rows: readonly Read[]): OcrWord[] =>
  rows.map(([text, x, y, w, h, confidence]) => ({
    text,
    confidence,
    bbox: { x, y, w, h },
  }));

const hits = (a: Rect, b: Rect) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const word = (rows: readonly Read[], text: string) => {
  const r = rows.find((x) => x[0] === text)!;
  return { x: r[1], y: r[2], w: r[3], h: r[4] };
};

const DNI4_BACK: readonly Read[] = [
  ['S-N', 0.543, 0.094, 0.048, 0.031, 91],
  ['MADRID', 0.286, 0.136, 0.081, 0.031, 67],
  ['MADRID', 0.285, 0.181, 0.1, 0.031, 88],
  ['MADRID', 0.285, 0.357, 0.1, 0.031, 50],
  ['SNE', 0.593, 0.343, 0.207, 0.065, 3],
  ['MADRID', 0.284, 0.401, 0.117, 0.047, 74],
  ['HIJO/A', 0.283, 0.497, 0.066, 0.027, 80],
  ['DE', 0.36, 0.497, 0.03, 0.027, 80],
  ['JUAN', 0.285, 0.533, 0.064, 0.031, 92],
  ['/', 0.371, 0.532, 0.012, 0.031, 90],
  ['CARMEN', 0.404, 0.531, 0.117, 0.034, 92],
  ['IDESPCAAOO0000499999999R<<<<<<', 0.058, 0.671, 0.863, 0.057, 43],
  ['ESPANOLA<ESPANOLA<<CARMEN<<<<<', 0.056, 0.825, 0.864, 0.055, 86],
  ['28391A6DK', 0.05, 0.4, 0.02, 0.2, 80],
];

const DNIE2_BACK: readonly Read[] = [
  ['MADRID', 0.037, 0.131, 0.123, 0.065, 96],
  ['C/', 0.037, 0.295, 0.041, 0.061, 90],
  ['JULIAN', 0.085, 0.295, 0.138, 0.061, 95],
  ['GONZALEZ', 0.25, 0.323, 0.162, 0.034, 93],
  ['SEGADOR', 0.44, 0.324, 0.142, 0.033, 91],
  ['S/N', 0.611, 0.321, 0.056, 0.036, 96],
  ['EQUIPO', 0.658, 0.5, 0.07, 0.02, 90],
  ['NUEVE-CAR', 0.66, 0.54, 0.19, 0.035, 90],
  ['IDESPAAAOOO0003000000511<<<<<<', 0.065, 0.681, 0.897, 0.052, 35],
  ['ESPANOL<ESPANOL<<JUAN<<<<<<<<<', 0.064, 0.839, 0.898, 0.049, 86],
];

const DNI3_FRONT: readonly Read[] = [
  ['APELLIDOS', 0.398, 0.256, 0.082, 0.05, 95],
  ['ESPAÑOLA', 0.401, 0.305, 0.134, 0.033, 96],
  ['CARMEN', 0.401, 0.444, 0.099, 0.031, 96],
  ['FECHA', 0.399, 0.594, 0.046, 0.02, 96],
  ['NACIMIENTO', 0.474, 0.594, 0.085, 0.021, 96],
  ['1980', 0.506, 0.627, 0.065, 0.033, 96],
  ['NUM', 0.4, 0.688, 0.029, 0.019, 51],
  ['SOPORT', 0.434, 0.686, 0.055, 0.021, 82],
  ['VALIDEZ:', 0.58, 0.673, 0.058, 0.048, 96],
  ['BAADOO431', 0.401, 0.719, 0.146, 0.034, 86],
  ['01', 0.585, 0.719, 0.03, 0.034, 90],
  ['01', 0.63, 0.719, 0.03, 0.034, 90],
  ['2025', 0.686, 0.719, 0.064, 0.034, 95],
  ['99999999R', 0.1, 0.9, 0.3, 0.05, 90],
];

const DNIE2_FRONT: readonly Read[] = [
  ['JUAN', 0.295, 0.318, 0.109, 0.036, 73],
  ['VÁLIDO', 0.293, 0.603, 0.049, 0.046, 94],
  ['HASTA', 0.351, 0.603, 0.043, 0.046, 96],
  ['01', 0.295, 0.64, 0.03, 0.036, 90],
  ['06', 0.35, 0.64, 0.03, 0.036, 90],
  ['2016', 0.419, 0.639, 0.078, 0.036, 96],
  ['DNI', 0.034, 0.863, 0.045, 0.056, 91],
  ['O0000051T', 0.033, 0.91, 0.218, 0.048, 73],
];

describe('anchoredZones, back', () => {
  const found = anchoredZones('back', 'dni4', read(DNI4_BACK));

  it('covers the birthplace line the template does not reach', () => {
    const line = word(DNI4_BACK, 'MADRID');
    const second = { x: 0.284, y: 0.401, w: 0.117, h: 0.047 };
    expect(
      found.some((a) => a.zone === 'address' && hits(a.rect, second)),
    ).toBe(true);
    expect(line).toBeDefined();
  });

  it('puts the line under HIJO/A DE in parents', () => {
    const parents = found.filter((a) => a.zone === 'parents');
    expect(parents).toHaveLength(1);
    expect(hits(parents[0]!.rect, word(DNI4_BACK, 'CARMEN'))).toBe(true);
    expect(hits(parents[0]!.rect, word(DNI4_BACK, 'JUAN'))).toBe(true);
  });

  it('leaves the MRZ, low-confidence noise and the equipment code alone', () => {
    for (const a of found) {
      expect(a.rect.y + a.rect.h).toBeLessThan(0.65);
      expect(hits(a.rect, word(DNI4_BACK, 'SNE'))).toBe(false);
    }
  });

  it('never covers the EQUIPO label or value', () => {
    const dnie2 = anchoredZones('back', 'dnie2', read(DNIE2_BACK));
    for (const a of dnie2) {
      expect(hits(a.rect, word(DNIE2_BACK, 'EQUIPO'))).toBe(false);
      expect(hits(a.rect, word(DNIE2_BACK, 'NUEVE-CAR'))).toBe(false);
    }
    const equipo = read([
      ['EQUIPO', 0.02, 0.4, 0.07, 0.02, 90],
      ['NUEVE-CAR', 0.02, 0.45, 0.08, 0.035, 90],
    ]);
    expect(anchoredZones('back', 'dni3', equipo)).toEqual([]);
    expect(anchoredZones('back', 'dni4', equipo)).toHaveLength(2);
  });

  it('joins a street line into one value and covers it', () => {
    const dnie2 = anchoredZones('back', 'dnie2', read(DNIE2_BACK));
    const street = dnie2.find((a) =>
      hits(a.rect, word(DNIE2_BACK, 'SEGADOR')),
    )!;
    expect(street.rect.x).toBeLessThanOrEqual(0.085);
    expect(street.rect.x + street.rect.w).toBeGreaterThanOrEqual(0.667);
  });

  it('ignores digit-only noise and rotated text', () => {
    expect(
      anchoredZones(
        'back',
        'dni3',
        read([
          ['77177777', 0.627, 0.131, 0.117, 0.069, 70],
          ['28391A6DK', 0.04, 0.4, 0.02, 0.2, 90],
        ]),
      ),
    ).toEqual([]);
  });
});

/** One printed line: the tokens laid out left to right from `x`, 0.012 apart. */
const line = (tokens: string, x: number, y: number): Read[] => {
  let at = x;
  return tokens.split(' ').map((token) => {
    const w = 0.0145 * token.length + 0.01;
    const row: Read = [token, at, y, w, 0.034, 92];
    at += w + 0.012;
    return row;
  });
};

const backCount = (rows: readonly Read[]) =>
  anchoredZones('back', 'dni4', read(rows)).length;

describe('anchoredZones, which lines are values', () => {
  const MRZ: readonly Read[] = [
    ['IDESPCAAOO0000499999999R<<<<<<', 0.058, 0.671, 0.863, 0.057, 90],
    ['ESPANOLA<ESPANOLA<<CARMEN<<<<<', 0.056, 0.825, 0.864, 0.055, 90],
  ];
  const madrid = (y: number, h: number): Read => [
    'MADRID',
    0.285,
    y,
    0.1,
    h,
    90,
  ];

  it('stops above the clearance over the first line of the MRZ read, or over the default place of the MRZ', () => {
    for (const [name, rows, count] of [
      ['ends where the clearance starts', [...MRZ, madrid(0.6, 0.056)], 1],
      ['ends a hair into it', [...MRZ, madrid(0.6, 0.057)], 0],
      [
        'ends a hair into a first MRZ line read as two words',
        [
          ['IDESPCAAOO0000', 0.058, 0.671, 0.35, 0.057, 90],
          ['499999999R<<<<<<', 0.42, 0.671, 0.5, 0.057, 90],
          MRZ[1]!,
          madrid(0.6, 0.057),
        ],
        0,
      ],
      ['reaches below it', [...MRZ, madrid(0.63, 0.03)], 0],
      ['is between two lines of the MRZ', [...MRZ, madrid(0.757, 0.031)], 0],
      ['ends above the default MRZ', [madrid(0.5, 0.03)], 1],
      ['ends below the default MRZ', [madrid(0.62, 0.03)], 0],
    ] as const) {
      expect(backCount(rows), name).toBe(count);
    }
  });

  it('does not take a street line with one stray filler for the MRZ', () => {
    const rows: Read[] = [
      ['C/', 0.285, 0.3, 0.05, 0.03, 90],
      ['GRANVIADELESCORTSCATALANES<12', 0.35, 0.3, 0.5, 0.03, 90],
      ['MADRID', 0.285, 0.4, 0.1, 0.03, 90],
      ['IDESPCAAOO0000499999999R<<<<<<', 0.058, 0.7, 0.863, 0.05, 90],
    ];
    expect(backCount(rows)).toBe(2);
  });

  it('does not take a line of short words for the MRZ', () => {
    const rows: Read[] = [
      ['A<', 0.1, 0.4, 0.03, 0.03, 90],
      ['B', 0.2, 0.4, 0.03, 0.03, 90],
      ['C', 0.3, 0.4, 0.03, 0.03, 90],
      madrid(0.5, 0.056),
    ];
    expect(backCount(rows)).toBe(1);
  });

  it('keeps the words of a line apart only beyond the gap', () => {
    for (const [x, count] of [
      [0.31, 1],
      [0.311, 2],
    ] as const) {
      const rows: Read[] = [
        ['MADRID', 0.2, 0.1, 0.05, 0.03, 90],
        ['CENTRO', x, 0.1, 0.1, 0.03, 90],
      ];
      expect(backCount(rows), `second word at ${x}`).toBe(count);
    }
  });

  it('takes the words that look printed and the lines that hold one that reads', () => {
    const word = (
      text: string,
      over: Partial<Record<'w' | 'h' | 'conf', number>> = {},
    ): Read => [text, 0.3, 0.1, over.w ?? 0.1, over.h ?? 0.03, over.conf ?? 90];
    const after = (text: string): Read => [text, 0.42, 0.1, 0.05, 0.03, 90];
    for (const [name, rows, count] of [
      ['the minimum confidence', [word('MADRID', { conf: 60 })], 1],
      ['just under it', [word('MADRID', { conf: 59 })], 0],
      ['no confidence', [['MADRID', 0.3, 0.1, 0.1, 0.03] as never], 1],
      ['the minimum height', [word('MADRID', { h: 0.012 })], 1],
      ['a hair too short', [word('MADRID', { h: 0.011 })], 0],
      ['the maximum height', [word('MADRID', { h: 0.07 })], 1],
      ['a hair too tall', [word('MADRID', { h: 0.071 })], 0],
      ['twice as tall as wide', [word('MADRID', { w: 0.015 })], 0],
      ['a little wider than that', [word('MADRID', { w: 0.016 })], 1],
      ['three letters', [word('ABC')], 1],
      ['two letters', [word('AB')], 0],
      ['two letters and a filler', [word('MA<')], 0],
      ['a letter and two digits', [word('D'), after('12')], 1],
      ['a letter and one digit', [word('D'), after('1')], 0],
      ['a letter and a digit and a letter', [word('D'), after('B2')], 0],
      ['a letter and a letter after a digit', [word('D'), after('2B')], 0],
    ] as const) {
      expect(backCount(rows), name).toBe(count);
    }
  });

  it('leaves a stray mark at the end of a line out of its value', () => {
    const rows: Read[] = [
      ['MADRID', 0.3, 0.1, 0.1, 0.03, 90],
      ['-', 0.42, 0.1, 0.03, 0.03, 90],
    ];
    const [a] = anchoredZones('back', 'dni4', read(rows));
    expect(a!.rect.x + a!.rect.w).toBeCloseTo(0.408, 6);
  });
});

describe('anchoredZones, street lines', () => {
  it.each([
    ['C/ ADOLFO MARSILLACH 20 D 004 0014', 'C/', '0014'],
    ['C. BARRANCO DEL NOVILLO 26 P02 F', 'C.', 'F'],
    ['Pº DE LA CASTELLANA 5', 'Pº', '5'],
  ])('%s is covered from its first token to its last', (text, first, last) => {
    const rows = line(text, 0.285, 0.1);
    const found = anchoredZones('back', 'dni4', read(rows));
    expect(found).toHaveLength(1);
    const covered = found[0]!.rect;
    const [from, to] = [first, last].map((t) => rows.find((r) => r[0] === t)!);
    expect(covered.x).toBeCloseTo(from![1] - 0.008, 6);
    expect(covered.x + covered.w).toBeCloseTo(to![1] + to![3] + 0.008, 6);
    expect(covered.y).toBeCloseTo(0.1 - 0.008, 6);
    expect(covered.h).toBeCloseTo(0.034 + 0.016, 6);
  });

  it('does not take a lone short token for a line', () => {
    expect(backCount([['D', 0.3, 0.1, 0.02, 0.03, 95]])).toBe(0);
  });

  it('puts the lines under a read LUGAR DE NACIMIENTO in the birthplace zone, and not the label or the lines above it', () => {
    const rows = [
      ...line('C/ MAYOR 4', 0.285, 0.25),
      ...line('LUGAR DE NACIMIENTO', 0.285, 0.33),
      ...line('MADRID', 0.285, 0.37),
    ];
    const found = anchoredZones('back', 'dni4', read(rows));
    expect(found.map((a) => a.zone)).toEqual([
      'address',
      'address',
      'birthplace',
    ]);
  });

  it('puts a line in parents or birthplace only within the reach and the column of its label', () => {
    /** The label starts at x 0.5, y 0.1; the value line is `dx` right and `dy` down of it. */
    for (const [label, dx, dy, zone] of [
      ['HIJO/A DE', 0, 0.1, 'parents'],
      ['HIJO/A DE', 0, 0.11, 'address'],
      ['HIJO/A', 0, 0.06, 'parents'],
      ['LUGAR DE NACIMIENTO', 0, 0.14, 'birthplace'],
      ['LUGAR DE NACIMIENTO', 0, 0.15, 'address'],
      ['LUGAR DE NACIMIENTO', -0.05, 0.12, 'birthplace'],
      ['LUGAR DE NACIMIENTO', -0.06, 0.12, 'address'],
      ['LUGAR DE NACIMIENTO', 0.08, 0.12, 'birthplace'],
      ['LUGAR DE NACIMIENTO', 0.09, 0.12, 'address'],
    ] as const) {
      const rows = [
        ...line(label, 0.5, 0.1),
        ...line('MADRID', 0.5 + dx, 0.1 + dy),
      ];
      const found = anchoredZones('back', 'dni4', read(rows));
      expect(
        found.map((a) => a.zone),
        `${label} ${dx} ${dy}`,
      ).toEqual(['address', zone]);
    }
  });
});

describe('anchoredZones, front', () => {
  it('covers the support number, the validity and the optional birth date under their labels, even with a label half read', () => {
    const found = anchoredZones('front', 'dni3', read(DNI3_FRONT));
    expect(found.map((a) => a.zone).sort()).toEqual([
      'birthDate',
      'expiryDate',
      'idesp',
    ]);
    const idesp = found.find((a) => a.zone === 'idesp')!;
    expect(hits(idesp.rect, word(DNI3_FRONT, 'BAADOO431'))).toBe(true);
    const expiry = found.find((a) => a.zone === 'expiryDate')!;
    expect(hits(expiry.rect, word(DNI3_FRONT, '2025'))).toBe(true);
  });

  it('never covers names, surnames, the DNI number or the birth date outside its own zone', () => {
    for (const [model, rows] of [
      ['dni3', DNI3_FRONT],
      ['dnie2', DNIE2_FRONT],
    ] as const) {
      for (const a of anchoredZones('front', model, read(rows))) {
        for (const text of [
          'ESPAÑOLA',
          'CARMEN',
          '1980',
          '99999999R',
          'JUAN',
          'DNI',
          'O0000051T',
          'APELLIDOS',
        ]) {
          const w = rows.find((r) => r[0] === text);
          const own = text === '1980' && a.zone === 'birthDate';
          if (w && !own) expect(hits(a.rect, word(rows, text))).toBe(false);
        }
      }
    }
  });

  it('reads VÁLIDO HASTA on a 2.0 card', () => {
    const found = anchoredZones('front', 'dnie2', read(DNIE2_FRONT));
    expect(found).toHaveLength(1);
    expect(found[0]!.zone).toBe('expiryDate');
    expect(hits(found[0]!.rect, word(DNIE2_FRONT, '2016'))).toBe(true);
  });

  it('reads FECHA NACIMIENTO on a 3.0 and NACIMIENTO on a 4.0, and the value under it', () => {
    const found = anchoredZones('front', 'dni3', read(DNI3_FRONT));
    const birth = found.filter((a) => a.zone === 'birthDate');
    expect(birth).toHaveLength(1);
    expect(hits(birth[0]!.rect, word(DNI3_FRONT, '1980'))).toBe(true);
    const dni4 = read([
      ['NACIMIENTO', 0.78, 0.51, 0.1, 0.02, 90],
      ['01', 0.78, 0.535, 0.03, 0.03, 90],
      ['1980', 0.88, 0.535, 0.07, 0.03, 90],
    ]);
    expect(anchoredZones('front', 'dni4', dni4).map((a) => a.zone)).toEqual([
      'birthDate',
    ]);
    expect(anchoredZones('front', 'dni3', dni4)).toEqual([]);
  });

  it('knows EMISIÓN only on the 4.0 and finds nothing when no label was read', () => {
    const emision = read([
      ['EMISION', 0.387, 0.58, 0.06, 0.03, 90],
      ['02', 0.39, 0.615, 0.03, 0.04, 90],
      ['2021', 0.45, 0.615, 0.07, 0.04, 90],
    ]);
    expect(anchoredZones('front', 'dni4', emision).map((a) => a.zone)).toEqual([
      'issueDate',
    ]);
    expect(anchoredZones('front', 'dni3', emision)).toEqual([]);
    expect(
      anchoredZones(
        'front',
        'dni4',
        read([['ESPAÑOLA', 0.4, 0.3, 0.1, 0.03, 96]]),
      ),
    ).toEqual([]);
  });
});

describe('anchoredZones, front labels and values', () => {
  const zones = (model: 'dni3' | 'dni4' | 'dnie2', rows: readonly Read[]) =>
    anchoredZones('front', model, read(rows)).map((a) => a.zone);
  const value = (
    text: string,
    x: number,
    y: number,
    w = 0.06,
    conf = 95,
  ): Read => [text, x, y, w, 0.03, conf];
  const LABEL: Read = ['VALIDEZ', 0.5, 0.5, 0.1, 0.0625, 95];

  it('reads each label on the cards that print it', () => {
    for (const [label, model, expected] of [
      ['NUM SOPQRTE', 'dni3', ['idesp']],
      ['NUM SOPORT', 'dni3', ['idesp']],
      ['IDESP', 'dnie2', ['idesp']],
      ['IDESP', 'dni3', []],
      ['FECHA EXPEDICION', 'dni3', ['issueDate']],
    ] as const) {
      const rows = [...line(label, 0.3, 0.1), ...line('02 06 2021', 0.3, 0.18)];
      expect(zones(model, rows), `${label} on ${model}`).toEqual(expected);
    }
  });

  it('takes a value only within the reach and the column of its label', () => {
    const label: Read = ['VALIDEZ', 0.5, 0.02, 0.1, 0.02, 95];
    for (const [name, rows, count] of [
      ['at the reach below', [label, value('2025', 0.5, 0.13)], 1],
      ['a hair beyond it', [label, value('2025', 0.5, 0.1301)], 0],
      ['at the left of the column', [LABEL, value('2025', 0.45, 0.6)], 1],
      ['a hair further left', [LABEL, value('2025', 0.44, 0.6)], 0],
      [
        'read with low confidence',
        [LABEL, value('2025', 0.5, 0.6, 0.06, 30)],
        0,
      ],
    ] as const) {
      expect(zones('dni3', rows).length, name).toBe(count);
    }
  });

  it('tells labels one label height apart from labels on one row, and a taller word from the label line', () => {
    const apart: Read[] = [
      ['VALIDEZ', 0.25, 0.25, 0.1, 0.0625, 95],
      ['SOPORTE', 0.5, 0.3125, 0.1, 0.0625, 95],
      value('2025', 0.3, 0.4),
    ];
    const [expiry] = anchoredZones('front', 'dni3', read(apart));
    expect(hits(expiry!.rect, word(apart, 'SOPORTE'))).toBe(true);
    const tall: Read[] = [
      ['XYZW', 0.8, 0.28, 0.1, 0.04, 95],
      ['VALIDEZ', 0.3, 0.3, 0.1, 0.02, 95],
      ['2025', 0.3, 0.3 + 0.02 * 0.4, 0.06, 0.04, 95],
    ];
    expect(anchoredZones('front', 'dni3', read(tall))).toEqual([]);
  });

  it('stops at the column of the next label on the line', () => {
    const rows: Read[] = [
      LABEL,
      ['SOPORT', 0.67, 0.5, 0.1, 0.0625, 95],
      value('2025', 0.5, 0.6, 0.11),
      value('01', 0.67 - 0.01, 0.6),
    ];
    const [expiry, idesp] = anchoredZones('front', 'dni3', read(rows));
    expect([expiry!.zone, idesp!.zone]).toEqual(['expiryDate', 'idesp']);
    expect(hits(expiry!.rect, word(rows, '2025'))).toBe(true);
    expect(hits(expiry!.rect, word(rows, '01'))).toBe(false);
    expect(hits(idesp!.rect, word(rows, '01'))).toBe(true);
  });

  it.each([
    ['the first line below with something in the column', 0.1, 0.57, 0.62],
    ['what is printed to the left of the column', 0.2, 0.6, 0.6],
  ])('the value is %s, not the words elsewhere on its line', (_n, x, y, vy) => {
    const rows: Read[] = [LABEL, value('JUAN', x, y), value('2025', 0.5, vy)];
    const [a] = anchoredZones('front', 'dni3', read(rows));
    expect(hits(a!.rect, word(rows, '2025'))).toBe(true);
    expect(hits(a!.rect, word(rows, 'JUAN'))).toBe(false);
  });

  it('leaves out a DNI number, however it was read, and nothing else', () => {
    for (const [name, tokens, count] of [
      ['a DNI number in two words', ['1234', '5678Z'], 0],
      ['a letter before it', ['X12345678Z'], 1],
      ['letters after it', ['12345678ZZ'], 1],
      ['nine letters', ['ABCDEFGHI'], 1],
      ['nine digits', ['123456789'], 1],
    ] as const) {
      const rows = [LABEL, ...line(tokens.join(' '), 0.5, 0.6)];
      expect(zones('dni3', rows).length, name).toBe(count);
    }
  });
});

describe('addAnchored', () => {
  const back = templateFor('dni4', 'back');

  describe('the birth date, which the person opts into', () => {
    const front = templateFor('dni3', 'front');
    const outside = {
      zone: 'birthDate' as const,
      rect: { x: 0.3, y: 0.3, w: 0.1, h: 0.04 },
    };
    const added = (boxes: typeof front) =>
      addAnchored(boxes, [outside]).find((b) => b.id === 'birthDate-ocr1')!;

    it('stays as hidden as its template box when the reading adds a line', () => {
      expect(added(front).on).toBe(false);
    });

    it('is covered along with its template box once the person turned it on', () => {
      const on = front.map((b) =>
        b.zone === 'birthDate' ? { ...b, on: true } : b,
      );
      expect(added(on).on).toBe(true);
    });

    it('adds nothing for a value the switched-off box already reaches', () => {
      const own = front.find((b) => b.zone === 'birthDate')!.rect;
      expect(addAnchored(front, [{ zone: 'birthDate', rect: own }])).toBe(
        front,
      );
    });
  });

  it('adds a box for each value outside the template, switched on, and keeps every template box', () => {
    const switchedOff = back.map((b) =>
      b.zone === 'address' ? { ...b, on: false } : b,
    );
    const outside = [
      { zone: 'address' as const, rect: { x: 0.7, y: 0.3, w: 0.1, h: 0.04 } },
      { zone: 'address' as const, rect: { x: 0.05, y: 0.93, w: 0.1, h: 0.04 } },
    ];
    const out = addAnchored(switchedOff, outside);
    expect(out).toHaveLength(back.length + 2);
    for (const b of switchedOff) expect(out).toContainEqual(b);
    expect(out.slice(-2).map((b) => [b.id, b.zone, b.on])).toEqual([
      ['address-ocr1', 'address', true],
      ['address-ocr2', 'address', true],
    ]);
    expect(addAnchored(out, outside)).toBe(out);
  });

  it('adds a hidden box for a birth date the template has no box for', () => {
    const added = addAnchored(back, [
      { zone: 'birthDate', rect: { x: 0.7, y: 0.3, w: 0.1, h: 0.04 } },
    ]).at(-1)!;
    expect([added.id, added.on]).toEqual(['birthDate-ocr1', false]);
  });

  it('covers a value from the share of it the boxes hold, not under', () => {
    const box = (w: number) => ({
      id: 'a',
      zone: 'address' as const,
      rect: { x: 0, y: 0, w, h: 1 },
      on: true,
    });
    const found = [
      { zone: 'address' as const, rect: { x: 0, y: 0, w: 1, h: 1 } },
    ];
    expect(addAnchored([box(0.6)], found)).toHaveLength(1);
    expect(addAnchored([box(0.594)], found)).toHaveLength(2);
    const inside = {
      zone: 'address' as const,
      rect: { x: 0.3, y: 0.08, w: 0.2, h: 0.05 },
    };
    expect(addAnchored(back, [inside])).toBe(back);
  });
});
