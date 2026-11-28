import { describe, expect, it } from 'vitest';
import type { ShareChoice } from '../../application/protect-copy';
import { addCustomBox } from '../../domain/masking/boxes';
import { templateFor } from '../../domain/masking/templates';
import { translate } from '../i18n';
import {
  exportNames,
  sealMissing,
  shareLabel,
  summaryRows,
  type Say,
} from './summary';

const say: Say = (key, vars) => translate('es', key, vars);
const boxes = {
  front: templateFor('dni4', 'front'),
  back: templateFor('dni4', 'back'),
};
const input = (share: ShareChoice) => ({
  purpose: ' Alquiler de piso ',
  recipient: ' Inmobiliaria Sol ',
  date: new Date(2026, 10, 26),
  boxes,
  share,
  kind: 'dni' as const,
});
const row = (share: ShareChoice, id: string) =>
  summaryRows(input(share), say).find((r) => r.id === id)!.value;

describe('summaryRows', () => {
  it('shows the typed text trimmed and the date as dd/mm/yyyy', () => {
    const rows = summaryRows(input({ sides: 'front', combined: false }), say);
    expect(rows.map((r) => r.id)).toEqual([
      'purpose',
      'recipient',
      'date',
      'covered',
      'share',
    ]);
    expect(rows[0]!.value).toBe('Alquiler de piso');
    expect(rows[1]!.value).toBe('Inmobiliaria Sol');
    expect(rows[2]!.value).toBe('26/11/2026');
  });

  it('describes each share choice', () => {
    expect(row({ sides: 'front', combined: true }, 'share')).toBe(
      'Solo anverso',
    );
    expect(row({ sides: 'back', combined: true }, 'share')).toBe(
      'Solo reverso',
    );
    expect(row({ sides: 'both', combined: true }, 'share')).toBe(
      'Las dos · En una imagen',
    );
    expect(row({ sides: 'both', combined: false }, 'share')).toBe(
      'Las dos · En dos imágenes',
    );
  });

  it('lists only the zones covered on the sides that are sent, photo and birth date included when on', () => {
    const front = row({ sides: 'front', combined: false }, 'covered');
    const back = row({ sides: 'back', combined: false }, 'covered');
    const both = row({ sides: 'both', combined: true }, 'covered');
    expect(front).toBe('Firma, Fechas, CAN, IDESP');
    expect(back).toBe(
      'Domicilio, IDESP, Padres, Zona de lectura, Lugar de nacimiento',
    );
    expect(both).toBe(
      'Firma, Fechas, CAN, IDESP, Domicilio, Padres, Zona de lectura, Lugar de nacimiento',
    );
    const all = {
      front: boxes.front.map((b) => ({ ...b, on: true })),
      back: [],
    };
    const rows = summaryRows(
      { ...input({ sides: 'front', combined: false }), boxes: all },
      say,
    );
    expect(rows.find((r) => r.id === 'covered')!.value).toBe(
      'Foto, Firma, Fechas, Fecha de nacimiento, CAN, IDESP',
    );
  });

  it('says nothing is covered when every box is off', () => {
    const off = {
      front: boxes.front.map((b) => ({ ...b, on: false })),
      back: [],
    };
    const rows = summaryRows(
      { ...input({ sides: 'front', combined: false }), boxes: off },
      say,
    );
    expect(rows.find((r) => r.id === 'covered')!.value).toBe('Nada');
  });

  it('names zones the user added', () => {
    const added = {
      front: addCustomBox([], { x: 0.1, y: 0.1, w: 0.2, h: 0.1 }),
      back: [],
    };
    const rows = summaryRows(
      { ...input({ sides: 'front', combined: false }), boxes: added },
      say,
    );
    expect(rows.find((r) => r.id === 'covered')!.value).toBe('Zona añadida');
  });
});

describe('shareLabel', () => {
  it('ignores the layout when only one side is sent', () => {
    expect(shareLabel({ sides: 'front', combined: false }, say)).toBe(
      shareLabel({ sides: 'front', combined: true }, say),
    );
  });
});

describe('exportNames', () => {
  it('gives one name per image protectCopy returns', () => {
    expect(exportNames('DP-ABC123', ['both'])).toEqual([
      'dni-protegido-DP-ABC123.jpg',
    ]);
    expect(exportNames('DP-ABC123', ['front', 'back'])).toEqual([
      'dni-protegido-DP-ABC123-anverso.jpg',
      'dni-protegido-DP-ABC123-reverso.jpg',
    ]);
    expect(exportNames('DP-ABC123', ['front'])).toEqual([
      'dni-protegido-DP-ABC123-anverso.jpg',
    ]);
    expect(exportNames('DP-ABC123', ['back'])).toEqual([
      'dni-protegido-DP-ABC123-reverso.jpg',
    ]);
  });
});

describe('a passport summary', () => {
  const passport = {
    ...input({ sides: 'front', combined: false }),
    boxes: {
      front: templateFor('passport', 'front'),
      back: templateFor('passport', 'back'),
    },
    kind: 'passport' as const,
  };

  it('names the zones it covers, leaves out the photo, and says it is the data page', () => {
    const rows = summaryRows(passport, say);
    const get = (id: string) => rows.find((r) => r.id === id)!.value;
    expect(get('covered')).toBe(
      'Firma, Fechas, Número personal, Autoridad, Lugar de nacimiento, Zona de lectura',
    );
    expect(get('share')).toBe('Página de datos');
  });

  it('exports one file named without a side', () => {
    expect(exportNames('DP-ABC123', ['front'], 'passport')).toEqual([
      'dni-protegido-DP-ABC123.jpg',
    ]);
  });
});

describe('sealMissing', () => {
  it.each([
    [true, false, true],
    [true, true, false],
    [false, false, false],
    [false, true, false],
  ])('asked %s, sealed %s: %s', (sealRequested, sealed, expected) => {
    expect(sealMissing({ sealRequested, sealed })).toBe(expected);
  });
});
