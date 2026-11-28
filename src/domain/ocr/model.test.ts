import { describe, expect, it } from 'vitest';
import type { Side } from '../masking/templates';
import type { OcrWord } from './match';
import { detectModel, faceOf, slotFaces } from './model';

/** Words at the given positions; the text is split on spaces. */
const words = (...items: [string, number, number][]): OcrWord[] =>
  items.flatMap(([text, x, y]) =>
    text.split(' ').map((t, i) => ({
      text: t,
      bbox: { x: x + i * 0.05, y, w: 0.04, h: 0.03 },
    })),
  );

describe('detectModel', () => {
  it.each<[string, Side, OcrWord[], string | undefined]>([
    [
      '4.0 front by its heading',
      'front',
      words(['REINO DE ESPAÑA', 0.4, 0.1], ['APELLIDOS', 0.4, 0.3]),
      'dni4',
    ],
    [
      '4.0 front when only EMISIÓN is read',
      'front',
      words(['EMISIÓN', 0.4, 0.6], ['NUM SOPORT', 0.4, 0.7]),
      'dni4',
    ],
    [
      '3.0 front by NUM SOPORT',
      'front',
      words(
        ['ESPAÑA', 0.1, 0.1],
        ['NUM SOPORT', 0.4, 0.7],
        ['VALIDEZ', 0.6, 0.7],
      ),
      'dni3',
    ],
    [
      'the birth date label alone says nothing: the 3.0 and the 2.0 both print it',
      'front',
      words(['FECHA DE NACIMIENTO', 0.4, 0.5]),
      undefined,
    ],
    [
      '2.0 front by its surname labels, even next to the birth date label',
      'front',
      words(
        ['SEGUNDO APELLIDO', 0.29, 0.2],
        ['FECHA DE NACIMIENTO', 0.29, 0.45],
      ),
      'dnie2',
    ],
    ['2.0 front by DNI NÚM', 'front', words(['DNI NÚM', 0.1, 0.9]), 'dnie2'],
    ['2.0 front by IDESP', 'front', words(['IDESP', 0.4, 0.6]), 'dnie2'],
    [
      '2.0 front by VÁLIDO HASTA',
      'front',
      words(['VÁLIDO HASTA', 0.4, 0.5]),
      'dnie2',
    ],
    [
      'a heading beats a later label',
      'front',
      words(['REINO DE ESPAÑA', 0.4, 0.1], ['VALIDEZ', 0.6, 0.7]),
      'dni4',
    ],
    [
      'ignores case, accents and stray punctuation',
      'front',
      words(['reino,', 0.4, 0.1], ['de', 0.5, 0.1], ['españa,', 0.55, 0.1]),
      'dni4',
    ],
    ['unreadable front', 'front', words(['XQZ', 0.4, 0.1]), undefined],
    ['no words at all', 'front', [], undefined],
    [
      'a mark between the words of a label does not break it',
      'front',
      words(['VALIDO', 0.4, 0.5], ['-', 0.46, 0.5], ['HASTA', 0.5, 0.5]),
      'dnie2',
    ],
    [
      '2.0 back: birthplace first',
      'back',
      words(['LUGAR DE NACIMIENTO', 0.28, 0.1], ['DOMICILIO', 0.28, 0.4]),
      'dnie2',
    ],
    [
      '2.0 back: only the birthplace read',
      'back',
      words(['LUGAR DE NACIMIENTO', 0.28, 0.4]),
      'dnie2',
    ],
    [
      '3.0 back: address at the left, first',
      'back',
      words(['DOMICILIO', 0.04, 0.07], ['LUGAR DE NACIMIENTO', 0.3, 0.4]),
      'dni3',
    ],
    [
      '4.0 back: address further in, first',
      'back',
      words(['DOMICILIO', 0.3, 0.07], ['LUGAR DE NACIMIENTO', 0.3, 0.4]),
      'dni4',
    ],
    [
      'PRADO 2.0 front, as printed',
      'front',
      words(
        ['PRIMER APELLIDO', 0.29, 0.13],
        ['IDESP', 0.29, 0.54],
        ['VALIDO HASTA', 0.29, 0.62],
        ['DNI NUM.', 0.03, 0.87],
      ),
      'dnie2',
    ],
    [
      'PRADO 2.0 back, as printed',
      'back',
      words(
        ['LUGAR DE NACIMIENTO', 0.035, 0.06],
        ['HIJO DE', 0.035, 0.21],
        ['DOMICILIO', 0.035, 0.3],
        ['IDESPAAA000000', 0.06, 0.68],
      ),
      'dnie2',
    ],
    [
      'back with only the MRZ',
      'back',
      words(['IDESPBAA000431<<<<', 0.05, 0.7]),
      undefined,
    ],
  ])('%s', (_name, side, ws, expected) => {
    expect(detectModel(side, ws)).toBe(expected);
  });

  it('does not join the last word of one line to the first of the next', () => {
    expect(
      detectModel('front', [
        { text: 'VALIDO', bbox: { x: 0.3, y: 0.5, w: 0.05, h: 0.03 } },
        { text: 'HASTA', bbox: { x: 0.3, y: 0.6, w: 0.05, h: 0.03 } },
      ]),
    ).toBeUndefined();
  });

  it('reads a label even when the words arrive in any order', () => {
    expect(
      detectModel('front', [
        { text: 'HASTA', bbox: { x: 0.35, y: 0.5, w: 0.05, h: 0.03 } },
        { text: 'VALIDO', bbox: { x: 0.29, y: 0.502, w: 0.05, h: 0.03 } },
      ]),
    ).toBe('dnie2');
  });

  it('tells the labels of the back from look-alikes and ties', () => {
    for (const [name, ws, expected] of [
      [
        'an address column starting exactly at the limit',
        words(['DOMICILIO', 0.2, 0.07]),
        'dni4',
      ],
      [
        'a birthplace and an address on the same line',
        words(['DOMICILIO', 0.04, 0.2], ['LUGAR DE NACIMIENTO', 0.3, 0.2]),
        'dni3',
      ],
      [
        'a label of which only the first words are there',
        words(['LUGAR DE ESPAÑA', 0.3, 0.2]),
        undefined,
      ],
      ['LUGAR DE DOMICILIO', words(['LUGAR DE DOMICILIO', 0.3, 0.2]), 'dni4'],
    ] as const) {
      expect(detectModel('back', [...ws]), name).toBe(expected);
    }
  });

  it('does not take a label split across two lines as one', () => {
    expect(
      detectModel(
        'back',
        words(
          ['LUGAR DE', 0.3, 0.1],
          ['DOMICILIO', 0.3, 0.2],
          ['NACIMIENTO', 0.3, 0.3],
        ),
      ),
    ).toBe('dni4');
  });
});

describe('faceOf', () => {
  it.each<[string, OcrWord[], Side | undefined]>([
    [
      'an MRZ line makes a back',
      words(['IDESPBAA000431<<<<<<<<<<<<<<<<<<', 0.05, 0.7]),
      'back',
    ],
    [
      'an MRZ beats every front label',
      words(
        ['IDESPBAA000431<<<<<<<<<<<<<<<<<<', 0.05, 0.7],
        ['NOMBRE', 0.4, 0.4],
      ),
      'back',
    ],
    [
      'back labels make a back',
      words(['DOMICILIO', 0.04, 0.07], ['LUGAR DE NACIMIENTO', 0.3, 0.4]),
      'back',
    ],
    [
      'HIJO/A DE and EQUIPO make a back',
      words(['HIJO/A DE', 0.3, 0.5], ['EQUIPO', 0.05, 0.4]),
      'back',
    ],
    [
      'REINO DE ESPAÑA makes a front',
      words(['REINO DE ESPAÑA', 0.4, 0.1]),
      'front',
    ],
    [
      'a tie says nothing',
      words(['DOMICILIO', 0.04, 0.07], ['NOMBRE', 0.4, 0.4]),
      undefined,
    ],
    ['unreadable', words(['XQZ', 0.4, 0.1]), undefined],
    ['nothing', [], undefined],
  ])('%s', (_name, ws, expected) => {
    expect(faceOf(ws)).toBe(expected);
  });
});

describe('faceOf, one label at a time', () => {
  it('reads the variants of each label and the MRZ however it is written', () => {
    for (const [name, ws, expected] of [
      ['HIJO/A DE', words(['HIJO/A DE', 0.3, 0.5]), 'back'],
      ['HIJO DE', words(['HIJO DE', 0.3, 0.5]), 'back'],
      ['EQUIPO', words(['EQUIPO', 0.05, 0.4]), 'back'],
      ['APELLIDO', words(['APELLIDO', 0.4, 0.3]), 'front'],
      ['NUM SOPORT', words(['NUM SOPORT', 0.4, 0.7]), 'front'],
      ['NUM SOPORTE', words(['NUM SOPORTE', 0.4, 0.7]), 'front'],
      [
        'one back label against two front ones',
        words(
          ['DOMICILIO', 0.04, 0.07],
          ['NOMBRE', 0.4, 0.4],
          ['VALIDEZ', 0.6, 0.7],
        ),
        'front',
      ],
      [
        'an MRZ line in lowercase with a stray full stop',
        words(['idespbaa000431<<<<<<<<<<<<<<.', 0.05, 0.7]),
        'back',
      ],
    ] as const) {
      expect(faceOf([...ws]), name).toBe(expected);
    }
  });
});

describe('slotFaces', () => {
  it.each<[Side | undefined, Side | undefined, Side, Side]>([
    [undefined, undefined, 'front', 'back'],
    ['front', 'back', 'front', 'back'],
    ['back', 'front', 'back', 'front'],
    ['front', undefined, 'front', 'back'],
    [undefined, 'back', 'front', 'back'],
    ['back', undefined, 'back', 'front'],
    [undefined, 'front', 'back', 'front'],
    ['back', 'back', 'back', 'back'],
    ['front', 'front', 'front', 'front'],
  ])('front reads %s, back reads %s: %s and %s', (front, back, ...expected) => {
    expect(slotFaces({ front, back })).toEqual({
      front: expected[0],
      back: expected[1],
    });
  });
});
