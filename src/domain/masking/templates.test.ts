import { describe, expect, it } from 'vitest';
import type { Rect } from './boxes';
import { templateFor, type Model, type Side } from './templates';

const cases: [Model, Side, string[]][] = [
  [
    'dni4',
    'front',
    [
      'photo',
      'signature',
      'issueDate',
      'expiryDate',
      'birthDate',
      'can',
      'idesp',
      'idesp-window',
      'issueDate-ghost',
    ],
  ],
  ['dni4', 'back', ['address', 'idesp-window', 'parents', 'mrz', 'birthplace']],
  [
    'dni3',
    'front',
    [
      'photo',
      'signature',
      'issueDate',
      'expiryDate',
      'birthDate',
      'can',
      'idesp',
      'idesp-window',
    ],
  ],
  ['dni3', 'back', ['address', 'parents', 'mrz', 'birthplace']],
  [
    'dnie2',
    'front',
    ['photo', 'signature', 'expiryDate', 'birthDate', 'idesp', 'idesp-window'],
  ],
  [
    'dnie2',
    'back',
    ['address', 'address-province', 'parents', 'mrz', 'birthplace'],
  ],
  [
    'passport',
    'front',
    [
      'photo',
      'signature',
      'issueDate',
      'expiryDate',
      'birthDate',
      'personalNumber',
      'authority',
      'authority-number',
      'birthplace',
      'mrz',
    ],
  ],
  ['passport', 'back', []],
];

const overlap = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe('templateFor', () => {
  it.each(cases)(
    '%s %s has exactly its boxes, with their zones',
    (model, side, ids) => {
      const boxes = templateFor(model, side);
      expect(boxes.map((b) => b.id)).toEqual(ids);
      expect(boxes.map((b) => b.zone)).toEqual(
        ids.map((id) => id.split('-')[0]),
      );
    },
  );

  it.each(cases)(
    '%s %s: only the photo and the birth date are off by default',
    (model, side) => {
      for (const b of templateFor(model, side))
        expect(b.on).toBe(b.zone !== 'photo' && b.zone !== 'birthDate');
    },
  );

  it.each(cases)(
    '%s %s: boxes are inside the card and non-empty',
    (model, side) => {
      for (const { rect: r } of templateFor(model, side)) {
        expect(r.x).toBeGreaterThanOrEqual(0);
        expect(r.y).toBeGreaterThanOrEqual(0);
        expect(r.w).toBeGreaterThan(0);
        expect(r.h).toBeGreaterThan(0);
        expect(r.x + r.w).toBeLessThanOrEqual(1);
        expect(r.y + r.h).toBeLessThanOrEqual(1);
      }
    },
  );

  it.each(cases)(
    '%s %s: boxes do not overlap and ids are unique',
    (model, side) => {
      const boxes = templateFor(model, side);
      expect(new Set(boxes.map((b) => b.id)).size).toBe(boxes.length);
      if (model === 'passport') return;
      for (const [i, a] of boxes.entries()) {
        for (const b of boxes.slice(i + 1))
          expect(overlap(a.rect, b.rect)).toBe(false);
      }
    },
  );

  it('the passport covers what the user chose and leaves its number on view', () => {
    const on = templateFor('passport', 'front')
      .filter((b) => b.on)
      .map((b) => b.zone);
    expect(on).toEqual([
      'signature',
      'issueDate',
      'expiryDate',
      'personalNumber',
      'authority',
      'authority',
      'birthplace',
      'mrz',
    ]);
    const number = { x: 0.733, y: 0.119, w: 0.25, h: 0.062 };
    for (const b of templateFor('passport', 'front'))
      expect(overlap(b.rect, number)).toBe(false);
  });

  it('the passport boxes that are on leave the printed birth date uncovered when the page is framed exactly', () => {
    const birth = { x: 0.808, y: 0.341, w: 0.173, h: 0.031 };
    for (const b of templateFor('passport', 'front').filter((b) => b.on))
      expect(overlap(b.rect, birth)).toBe(false);
  });

  it('returns a fresh array each call', () => {
    expect(templateFor('dni4', 'front')).not.toBe(templateFor('dni4', 'front'));
  });
});
