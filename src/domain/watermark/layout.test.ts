import { describe, expect, it } from 'vitest';
import { parseCode } from '../copy-code/code';
import { CARD_H, CARD_W } from '../geometry/homography';
import {
  CHAR_WIDTH,
  LINE_HEIGHT,
  formatDate,
  layoutWatermark,
  runIntersects,
  validateFields,
  watermarkLine,
  type GlyphRun,
  type WatermarkFields,
} from './layout';

const fields: WatermarkFields = {
  purpose: 'alquiler',
  recipient: 'Inmobiliaria Sol',
  date: new Date(2026, 10, 26),
};
const LINE = watermarkLine(fields, parseCode('DP-7F3K2M')!);

describe('formatDate', () => {
  it.each([
    [new Date(2026, 10, 26), '26/11/2026'],
    [new Date(2026, 0, 5), '05/01/2026'],
    [new Date(2030, 11, 31), '31/12/2030'],
  ])('formats %s as %s', (d, expected) => {
    expect(formatDate(d)).toBe(expected);
  });
});

describe('watermarkLine', () => {
  it('uses the exact format', () => {
    expect(watermarkLine(fields, 1)).toBe(
      'Solo para alquiler · Inmobiliaria Sol · 26/11/2026 · DP-000001',
    );
  });

  it('trims the fields', () => {
    expect(
      watermarkLine({ ...fields, purpose: '  banco ', recipient: ' X  ' }, 0),
    ).toBe('Solo para banco · X · 26/11/2026 · DP-000000');
  });
});

describe('validateFields', () => {
  it.each([
    [fields, { ok: true }],
    [{ ...fields, purpose: 'a' }, { ok: true }],
    [{ ...fields, purpose: 'a'.repeat(40) }, { ok: true }],
    [{ ...fields, recipient: 'b'.repeat(40) }, { ok: true }],
    [
      { ...fields, purpose: '' },
      { ok: false, field: 'purpose', reason: 'empty' },
    ],
    [
      { ...fields, purpose: '   ' },
      { ok: false, field: 'purpose', reason: 'empty' },
    ],
    [
      { ...fields, recipient: '' },
      { ok: false, field: 'recipient', reason: 'empty' },
    ],
    [
      { ...fields, purpose: 'a'.repeat(41) },
      { ok: false, field: 'purpose', reason: 'too-long' },
    ],
    [
      { ...fields, recipient: 'b'.repeat(41) },
      { ok: false, field: 'recipient', reason: 'too-long' },
    ],
    [{ ...fields, purpose: ' ' + 'a'.repeat(40) + ' ' }, { ok: true }],
  ])('validates %#', (f, expected) => {
    expect(validateFields(f)).toEqual(expected);
  });
});

const rad = (deg: number) => (deg * Math.PI) / 180;

function rowsOf(runs: readonly GlyphRun[]): GlyphRun[][] {
  const rows: GlyphRun[][] = [];
  runs.forEach((r, i) => {
    const prev = runs[i - 1];
    const a = rad(r.angleDeg);
    const continues =
      prev !== undefined &&
      prev.angleDeg === r.angleDeg &&
      (r.x - prev.x) * Math.cos(a) + (r.y - prev.y) * Math.sin(a) > 0;
    if (continues) rows[rows.length - 1]!.push(r);
    else rows.push([r]);
  });
  return rows;
}

const width = (r: GlyphRun) => r.text.length * CHAR_WIDTH * r.scale;

const TIP_ANGLE = rad(-24);
const TIP_X =
  100 +
  4 * CHAR_WIDTH * Math.cos(TIP_ANGLE) +
  (LINE_HEIGHT / 2) * Math.sin(TIP_ANGLE);
const TIP_Y =
  100 +
  4 * CHAR_WIDTH * Math.sin(TIP_ANGLE) -
  (LINE_HEIGHT / 2) * Math.cos(TIP_ANGLE);
const MIN_X_45 = 100 - (LINE_HEIGHT / 2) * Math.sin(rad(45));

describe('runIntersects', () => {
  const run: GlyphRun = {
    text: 'abcd',
    x: 100,
    y: 100,
    angleDeg: 0,
    scale: 1,
    opacityJitter: 0,
  };
  it.each([
    [0, 1, 90, 90, 110, 110, true],
    [0, 1, 100 + 4 * CHAR_WIDTH + 1, 90, 200, 110, false],
    [0, 1, 0, 0, 99, 200, false],
    [0, 1, 0, 0, 200, 100 - LINE_HEIGHT / 2 - 1, false],
    [0, 1, 0, 100 + LINE_HEIGHT / 2 + 1, 200, 200, false],
    [0, 1, 100 + 4 * CHAR_WIDTH - 1, 100, 300, 300, true],
    [0, 1, 100, 89, 105, 92, true],
    [0, 1, 100 + 4 * CHAR_WIDTH - 5, 89, 100 + 4 * CHAR_WIDTH, 92, true],
    [0, 0.92, 110, 88, 120, 89, false],
    [0, 1.08, 110, 88.2, 120, 88.4, true],
    [45, 1, 130, 70, 140, 80, false],
    [45, 1, 120, 120, 130, 130, true],
    [-24, 1, 150, 72, 200, 110, false],
    [-24, 1, 95, 40, 145, 70, false],
    [-24, 1, 120, 90, 125, 95, true],
    [-24, 1, 90, 85, 96, 92, true],
    [-24, 1, TIP_X - 5, TIP_Y - 0.5, TIP_X + 5, TIP_Y + 5, true],
    [45, 1, 140, 0, 200, 300, false],
    [45, 1, 40, 0, MIN_X_45 - 0.5, 300, false],
  ])(
    'angle %i scale %f box [%f,%f,%f,%f] -> %s',
    (angleDeg, scale, x0, y0, x1, y1, expected) => {
      expect(runIntersects({ ...run, angleDeg, scale }, x0, y0, x1, y1)).toBe(
        expected,
      );
    },
  );

  it('counts a box that only touches the run as intersecting', () => {
    const right = 100 + 4 * CHAR_WIDTH;
    const top = 100 - LINE_HEIGHT / 2;
    const bottom = 100 + LINE_HEIGHT / 2;
    for (const [x0, y0, x1, y1] of [
      [right, 90, 200, 110],
      [0, 90, 100, 110],
      [90, bottom, 110, 200],
      [90, 0, 110, top],
    ] as const) {
      expect(runIntersects(run, x0, y0, x1, y1)).toBe(true);
    }
  });
});

describe.each([
  [CARD_W, CARD_H],
  [CARD_W, CARD_H * 2 + 24],
])('layoutWatermark %ix%i', (w, h) => {
  const runs = layoutWatermark(w, h, LINE, 42);
  const rows = rowsOf(runs);

  it('every 64x64 cell intersects a run', () => {
    const gaps: string[] = [];
    for (let y = 0; y < h; y += 64) {
      for (let x = 0; x < w; x += 64) {
        const x1 = Math.min(x + 64, w);
        const y1 = Math.min(y + 64, h);
        if (!runs.some((r) => runIntersects(r, x, y, x1, y1)))
          gaps.push(`${x},${y}`);
      }
    }
    expect(gaps).toEqual([]);
  });

  it('culls runs outside the raster and stays sparse', () => {
    expect(runs.every((r) => runIntersects(r, 0, 0, w, h))).toBe(true);
    expect(runs.length).toBeLessThan((400 * w * h) / (CARD_W * CARD_H));
  });

  it('keeps every row angle within -24 +- 3 and shared by the row', () => {
    expect(rows.length).toBeGreaterThan(10);
    for (const row of rows) {
      for (const r of row) {
        expect(r.angleDeg).toBeGreaterThanOrEqual(-27);
        expect(r.angleDeg).toBeLessThanOrEqual(-21);
        expect(r.angleDeg).toBe(row[0]!.angleDeg);
      }
    }
  });

  it('places the runs of a row on one line in the row direction', () => {
    for (const row of rows) {
      const a = rad(row[0]!.angleDeg);
      for (const r of row) {
        const off =
          -(r.x - row[0]!.x) * Math.sin(a) + (r.y - row[0]!.y) * Math.cos(a);
        expect(Math.abs(off)).toBeLessThan(1e-6);
      }
    }
  });

  it('separates consecutive runs in a row by at least one line height', () => {
    for (const row of rows) {
      row.slice(1).forEach((r, i) => {
        const p = row[i]!;
        const a = rad(p.angleDeg);
        const along = (r.x - p.x) * Math.cos(a) + (r.y - p.y) * Math.sin(a);
        expect(along - width(p)).toBeGreaterThanOrEqual(LINE_HEIGHT - 1e-6);
      });
    }
  });

  it('spaces rows 2.2 line heights apart within the offset jitter', () => {
    const offsets = rows.map((row) => {
      const r = row[0]!;
      const a = rad(r.angleDeg);
      return (r.x - w / 2) * -Math.sin(a) + (r.y - h / 2) * Math.cos(a);
    });
    offsets.slice(1).forEach((o, i) => {
      expect(o - offsets[i]!).toBeGreaterThanOrEqual(1.5 * LINE_HEIGHT);
      expect(o - offsets[i]!).toBeLessThanOrEqual(2.9 * LINE_HEIGHT);
    });
  });

  it('keeps scale and opacity jitter in band and uses it', () => {
    for (const r of runs) {
      expect(r.text).toBe(LINE);
      expect(r.scale).toBeGreaterThanOrEqual(0.92);
      expect(r.scale).toBeLessThanOrEqual(1.08);
      expect(Math.abs(r.opacityJitter)).toBeLessThanOrEqual(0.15);
    }
    expect(Math.max(...runs.map((r) => r.scale))).toBeGreaterThan(1.05);
    expect(Math.min(...runs.map((r) => r.scale))).toBeLessThan(0.95);
    expect(Math.max(...runs.map((r) => r.opacityJitter))).toBeGreaterThan(0.1);
    expect(Math.min(...runs.map((r) => r.opacityJitter))).toBeLessThan(-0.1);
    expect(new Set(rows.map((row) => row[0]!.angleDeg)).size).toBeGreaterThan(
      5,
    );
  });
});

describe('layoutWatermark seeds', () => {
  const runs = layoutWatermark(CARD_W, CARD_H, LINE, 42);

  it('matches a stored snapshot of the first runs', () => {
    const round = (n: number) => Math.round(n * 100) / 100;
    expect(
      runs.slice(0, 3).map((r) => ({
        x: round(r.x),
        y: round(r.y),
        angleDeg: round(r.angleDeg),
        scale: round(r.scale),
        opacityJitter: round(r.opacityJitter),
      })),
    ).toEqual([
      { x: -172.47, y: 97.69, angleDeg: -24.19, scale: 1, opacityJitter: 0.03 },
      {
        x: -228.47,
        y: 184.59,
        angleDeg: -24.15,
        scale: 0.95,
        opacityJitter: 0.09,
      },
      {
        x: -179.34,
        y: 202.98,
        angleDeg: -24.13,
        scale: 1.01,
        opacityJitter: -0.09,
      },
    ]);
  });

  it('differs between seeds', () => {
    expect(layoutWatermark(CARD_W, CARD_H, LINE, 43)).not.toEqual(runs);
  });
});
