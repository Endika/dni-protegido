import { describe, expect, it } from 'vitest';
import {
  dataPageFirst,
  hasMrzBand,
  mrzScore,
} from '../../src/domain/geometry/data-page';
import {
  TRUSTED_CONFIDENCE,
  detectCards,
  uprightOrder,
} from '../../src/domain/geometry/detect-card';
import { initialFraming, needsCheck } from '../../src/domain/geometry/framing';
import {
  CARD_W,
  PASSPORT_H,
  warpToSize,
} from '../../src/domain/geometry/homography';
import type { Quad } from '../../src/domain/geometry/quad';
import type { Raster } from '../../src/domain/image/pixels';
import { makePassportPage } from '../support/passport';
import {
  a4TwoPassports,
  onDarkTable,
  type PassportSheet,
  type SpreadSpec,
} from '../support/passport-sheet';
import { uncoveredFields } from '../support/field-coverage';
import { upsideDown } from '../support/export-check';
import { cornerError } from '../support/quad-error';
import {
  plainBackground,
  renderScene,
  type BackgroundKind,
} from '../support/scenes';

const TOLERANCE = 0.02;
const RADIUS = 14;

const page: Raster = await makePassportPage();

/** Drawing an A4 sheet and finding its pages takes seconds, so the tests that look at the same one share it. */
const memo = <T>(make: (specs?: readonly SpreadSpec[]) => Promise<T>) => {
  const made = new Map<string, Promise<T>>();
  return (specs?: readonly SpreadSpec[]) => {
    const key = JSON.stringify(specs ?? 'default');
    const result = made.get(key) ?? make(specs);
    made.set(key, result);
    return result;
  };
};
const withPages = (sheet: PassportSheet) => ({
  sheet,
  found: detectCards(sheet.raster, 'passport'),
});
const drawn = memo(a4TwoPassports);
const flatbed = memo(async (specs) => withPages(await drawn(specs)));
const darkTable = memo(async (specs) =>
  withPages(onDarkTable(await drawn(specs))),
);

function onTable(
  background: BackgroundKind,
  rotation: number,
  perspective: readonly [number, number],
  share = 0.4,
  size: readonly [number, number] = [1800, 1350],
  face: Raster = page,
) {
  return renderScene({
    w: size[0],
    h: size[1],
    background,
    seed: 5,
    cards: [
      {
        seed: 1,
        tint: 'none',
        share,
        rotation,
        perspective,
        at: [0.5, 0.5],
        face,
        radius: RADIUS,
      },
    ],
  });
}

describe('passport data page scenes', () => {
  const photos: readonly [string, BackgroundKind, number, [number, number]][] =
    [
      ['flat on a wooden table', 'wood', 0, [0, 0]],
      ['on wood, turned 15 degrees, a little perspective', 'wood', 15, [6, -4]],
      ['on a black cloth, turned -20 degrees', 'black', -20, [-8, 5]],
      ['on a dark table, steep pitch', 'darkwood', 8, [0, 30]],
      ['on wood, rotated 180 degrees', 'wood', 180, [4, -3]],
      ['on a grey table', 'table', -7, [5, 3]],
    ];
  for (const [name, background, rotation, perspective] of photos) {
    it(`${name}: found within 2 % of the diagonal and trusted`, () => {
      const { raster, truth } = onTable(background, rotation, perspective);
      const found = detectCards(raster, 'passport');
      const errors = found.map((d) =>
        cornerError(d.quad, truth[0]!, raster.w, raster.h, rotation === 180),
      );
      const best = errors.indexOf(Math.min(...errors));
      expect(errors[best]).toBeLessThan(TOLERANCE);
      expect(found[best]!.confidence).toBeGreaterThanOrEqual(
        TRUSTED_CONFIDENCE,
      );
      expect(found).toHaveLength(1);
    });
  }

  it('a photo already cropped to the page puts the corners on its edges', () => {
    const raster = page;
    const framing = initialFraming(
      raster.w,
      raster.h,
      detectCards(raster, 'passport'),
      'passport',
    );
    expect(framing.kind).toBe('edges');
  });

  it('a page with a margin of table around it is found, not taken as already cropped', () => {
    const scene = onTable('wood', 0, [0, 0], 0.85, [1900, 1400]);
    const framing = initialFraming(
      scene.raster.w,
      scene.raster.h,
      detectCards(scene.raster, 'passport'),
      'passport',
    );
    expect(framing.kind).not.toBe('manual');
    expect(
      cornerError(
        framing.quad,
        scene.truth[0]!,
        scene.raster.w,
        scene.raster.h,
      ),
    ).toBeLessThan(TOLERANCE);
  });

  describe('wrong shapes', () => {
    it('an ID-1 card is not a passport page', () => {
      const { raster } = renderScene({
        w: 1800,
        h: 1350,
        background: 'wood',
        seed: 5,
        cards: [
          {
            seed: 1,
            tint: 'none',
            share: 0.4,
            rotation: 10,
            perspective: [4, -3],
            at: [0.5, 0.5],
          },
        ],
      });
      expect(detectCards(raster, 'passport')).toEqual([]);
    });

    it('a passport page is not an ID-1 card', () => {
      const { raster } = onTable('wood', 10, [4, -3]);
      expect(detectCards(raster, 'dni')).toEqual([]);
    });

    it('a wide banner is not a passport page', () => {
      const banner = renderScene({
        w: 2400,
        h: 1200,
        background: 'wood',
        seed: 5,
        cards: [
          {
            seed: 2,
            tint: 'none',
            share: 0.3,
            rotation: 0,
            perspective: [0, 0],
            at: [0.5, 0.5],
            face: stretched(page, 3.4),
            radius: RADIUS,
          },
        ],
      });
      expect(detectCards(banner.raster, 'passport')).toEqual([]);
    });
  });
});

/** The page stretched to `ratio` times its width, a long strip. */
function stretched(src: Raster, ratio: number): Raster {
  const w = Math.round(src.w * ratio);
  const data = new Uint8ClampedArray(w * src.h * 4);
  for (let y = 0; y < src.h; y++)
    for (let x = 0; x < w; x++) {
      const from = (y * src.w + Math.min(src.w - 1, Math.floor(x / ratio))) * 4;
      data.set(src.data.subarray(from, from + 4), (y * w + x) * 4);
    }
  return { w, h: src.h, data };
}

/** An open passport: the facing page on the left, the data page on the right, and the shaded crease of the fold between them. */
function booklet(facing: Raster, data: Raster): Raster {
  const crease = 18;
  const w = facing.w + data.w;
  const out = new Uint8ClampedArray(w * data.h * 4);
  for (let y = 0; y < data.h; y++) {
    out.set(
      facing.data.subarray(y * facing.w * 4, (y + 1) * facing.w * 4),
      y * w * 4,
    );
    out.set(
      data.data.subarray(y * data.w * 4, (y + 1) * data.w * 4),
      (y * w + facing.w) * 4,
    );
    for (let g = 0; g < crease; g++) {
      const shade = 1 - 0.45 * (1 - g / crease) ** 2;
      const o = (y * w + facing.w - crease + g) * 4;
      for (let k = 0; k < 3; k++) out[o + k] = out[o + k]! * shade;
    }
  }
  return { w, h: data.h, data: out };
}

function visaPage(): Raster {
  const bg = plainBackground(page.w, page.h, 'paper', 3);
  for (let y = 80; y < page.h - 80; y += 140)
    for (let x = 100; x < page.w - 100; x += 4)
      if ((x / 4 + y) % 9 < 5) {
        const o = (y * page.w + x) * 4;
        bg.data[o] = bg.data[o + 1] = 150;
        bg.data[o + 2] = 175;
      }
  return bg;
}

describe('an open passport: the data page, not the whole spread', () => {
  const spread = booklet(visaPage(), page);

  for (const [label, rotation, perspective] of [
    ['flat', 0, [0, 0]],
    ['turned and tilted', -9, [5, -3]],
  ] as const) {
    it(`${label}: the first offered page is the data page, and no quad covers both pages`, () => {
      const scene = renderScene({
        w: 2600,
        h: 1700,
        background: 'wood',
        seed: 9,
        cards: [
          {
            seed: 1,
            tint: 'none',
            share: 0.6,
            rotation,
            perspective,
            at: [0.5, 0.5],
            face: spread,
            radius: 6,
          },
        ],
      });
      const [tl, tr, br, bl] = scene.truth[0]! as Quad;
      const mid = (a: typeof tl, b: typeof tl) => ({
        x: (a.x + b.x) / 2,
        y: (a.y + b.y) / 2,
      });
      const [top, bottom] = [mid(tl, tr), mid(bl, br)];
      const truth: Quad = [top, tr, br, bottom];
      const found = dataPageFirst(
        scene.raster,
        detectCards(scene.raster, 'passport'),
      );
      expect(found.length).toBeGreaterThan(0);
      expect(
        cornerError(found[0]!.quad, truth, scene.raster.w, scene.raster.h),
      ).toBeLessThan(0.03);
      for (const d of found) {
        const xs = d.quad.map((p) => p.x);
        const width = Math.max(...xs) - Math.min(...xs);
        expect(width).toBeLessThan(
          0.75 *
            (Math.max(...[tl, tr, br, bl].map((p) => p.x)) -
              Math.min(...[tl, tr, br, bl].map((p) => p.x))),
        );
      }
    });
  }

  it('the data page carries the two machine-readable lines, the facing page does not', () => {
    expect(
      mrzScore(page, [
        { x: 0, y: 0 },
        { x: page.w, y: 0 },
        { x: page.w, y: page.h },
        { x: 0, y: page.h },
      ]),
    ).toBeGreaterThan(0.35);
    const visa = visaPage();
    expect(
      mrzScore(visa, [
        { x: 0, y: 0 },
        { x: visa.w, y: 0 },
        { x: visa.w, y: visa.h },
        { x: 0, y: visa.h },
      ]),
    ).toBeLessThan(0.35);
  });
});

describe('the MRZ band of a straightened page', () => {
  it('is there on the data page and missing on an A4 sheet that carries the page', () => {
    expect(hasMrzBand(page)).toBe(true);
    const sheet = plainBackground(2480, 3508, 'paper', 4);
    const w = 1500;
    const h = Math.round((w * page.h) / page.w);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const from =
          (Math.floor((y * page.h) / h) * page.w +
            Math.floor((x * page.w) / w)) *
          4;
        sheet.data.set(
          page.data.subarray(from, from + 4),
          ((500 + y) * 2480 + 490 + x) * 4,
        );
      }
    expect(hasMrzBand(sheet)).toBe(false);
  });

  it('is missing on a blank page', () => {
    expect(hasMrzBand(visaPage())).toBe(false);
  });
});

/** Correlation of the luma of two pages after both are cut down to a coarse grid. */
function likeness(a: Raster, b: Raster): number {
  const [gw, gh] = [48, 34];
  const cell = (r: Raster, i: number, j: number) => {
    let sum = 0;
    const [cw, ch] = [Math.floor(r.w / gw), Math.floor(r.h / gh)];
    for (let y = j * ch; y < (j + 1) * ch; y += 2)
      for (let x = i * cw; x < (i + 1) * cw; x += 2) {
        const o = (y * r.w + x) * 4;
        sum +=
          0.299 * r.data[o]! + 0.587 * r.data[o + 1]! + 0.114 * r.data[o + 2]!;
      }
    return sum;
  };
  const [va, vb] = [[], []] as [number[], number[]];
  for (let j = 0; j < gh; j++)
    for (let i = 0; i < gw; i++) {
      va.push(cell(a, i, j));
      vb.push(cell(b, i, j));
    }
  const mean = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length;
  const [ma, mb] = [mean(va), mean(vb)];
  let [cov, sa, sb] = [0, 0, 0];
  va.forEach((x, k) => {
    cov += (x - ma) * (vb[k]! - mb);
    sa += (x - ma) ** 2;
    sb += (vb[k]! - mb) ** 2;
  });
  return cov / Math.sqrt(sa * sb);
}

describe('an A4 scan with two open passports, each lying on its side', () => {
  const variants: readonly [string, readonly SpreadSpec[] | undefined][] = [
    ['pale print, slight skews', undefined],
    [
      'paler print still',
      [
        { dataLeft: false, skew: 1.1, at: [1250, 880], wash: 0.5 },
        { dataLeft: true, skew: -0.8, at: [1226, 2620], wash: 0.5 },
      ],
    ],
    [
      'data pages on the left of both spreads',
      [
        { dataLeft: true, skew: 1.1, at: [1250, 880] },
        { dataLeft: true, skew: -0.8, at: [1226, 2620] },
      ],
    ],
    [
      'data pages on the same side, one spread skewed 2.5 degrees',
      [
        { dataLeft: true, skew: 2.5, at: [1250, 880] },
        { dataLeft: true, skew: 0, at: [1240, 2620] },
      ],
    ],
  ];
  for (const [label, specs] of variants) {
    it(`${label}: both data pages are offered, top one first, straightened upright; no spread, facing page or sheet`, async () => {
      const { sheet, found } = await flatbed(specs);
      const { raster } = sheet;
      expect(found).toHaveLength(2);
      const framing = initialFraming(raster.w, raster.h, found, 'passport');
      expect(framing.kind).toBe('choose');
      const shown = dataPageFirst(raster, framing.candidates);
      expect(shown).toHaveLength(2);
      const reference = page;
      shown.forEach((d, i) => {
        const truth = sheet.spreads[i]!.data;
        const err = cornerError(d.quad, truth, raster.w, raster.h);
        expect(err).toBeLessThan(0.02);
        expect(d.confidence).toBeGreaterThanOrEqual(TRUSTED_CONFIDENCE);
        const straight = warpToSize(raster, d.quad, CARD_W, PASSPORT_H);
        expect(hasMrzBand(straight)).toBe(true);
        expect(likeness(straight, reference)).toBeGreaterThan(
          likeness(straight, upsideDown(reference)) + 0.2,
        );
        for (const other of sheet.spreads)
          expect(
            cornerError(d.quad, other.facing, raster.w, raster.h, true),
          ).toBeGreaterThan(0.1);
      });
    });
  }

  it('one spread alone is a single data page, with no picker', async () => {
    const { sheet, found } = await flatbed([
      { dataLeft: false, skew: 1.1, at: [1250, 1700] },
    ]);
    expect(found).toHaveLength(1);
    expect(
      cornerError(
        found[0]!.quad,
        sheet.spreads[0]!.data,
        sheet.raster.w,
        sheet.raster.h,
      ),
    ).toBeLessThan(0.02);
  });
});

describe('a photo of the printed scan on a dark table, the sheet edge in view', () => {
  for (const dataLeft of [false, true]) {
    const side = dataLeft ? 'left' : 'right';
    it(`data pages on the ${side} of their spreads: both are offered, and neither the sheet nor a facing page is`, async () => {
      const { sheet, found } = await darkTable([
        { dataLeft, skew: 1.1, at: [1250, 880] },
        { dataLeft, skew: -0.8, at: [1226, 2620] },
      ]);
      const { raster } = sheet;
      expect(found).toHaveLength(2);
      expect(initialFraming(raster.w, raster.h, found, 'passport').kind).toBe(
        'choose',
      );
      for (const d of found) {
        expect(d.confidence).toBeGreaterThanOrEqual(TRUSTED_CONFIDENCE - 0.15);
        const errors = sheet.spreads.map((s) =>
          cornerError(d.quad, s.data, raster.w, raster.h),
        );
        expect(Math.min(...errors)).toBeLessThan(0.02);
        const straight = warpToSize(raster, d.quad, CARD_W, PASSPORT_H);
        expect(hasMrzBand(straight)).toBe(true);
        expect(likeness(straight, page)).toBeGreaterThan(
          likeness(straight, upsideDown(page)) + 0.2,
        );
      }
      expect(
        new Set(
          found.map((d) =>
            sheet.spreads
              .map((s) => cornerError(d.quad, s.data, raster.w, raster.h))
              .indexOf(
                Math.min(
                  ...sheet.spreads.map((s) =>
                    cornerError(d.quad, s.data, raster.w, raster.h),
                  ),
                ),
              ),
          ),
        ).size,
      ).toBe(2);
    }, 60_000);
  }

  it('the whole sheet, with the lines of two passports in its band rows, is not a page with an MRZ band', async () => {
    const { raster } = (await darkTable()).sheet;
    const edge = 300;
    const all: Quad = uprightOrder([
      { x: edge, y: edge },
      { x: raster.w - edge, y: edge },
      { x: raster.w - edge, y: raster.h - edge },
      { x: edge, y: raster.h - edge },
    ]);
    expect(hasMrzBand(warpToSize(raster, all, 1600, 1131))).toBe(false);
  });
});

describe('the template alone, on the corners the sheet re-scan finds', () => {
  for (const dataLeft of [false, true])
    for (const onTable of [false, true]) {
      it(`data pages on the ${dataLeft ? 'left' : 'right'}, ${onTable ? 'photographed on a dark table' : 'flatbed'}: every default field is inside a box`, async () => {
        const { sheet, found } = await (onTable ? darkTable : flatbed)([
          { dataLeft, skew: 1.1, at: [1250, 880] },
          { dataLeft, skew: -0.8, at: [1226, 2620] },
        ]);
        expect(found).toHaveLength(2);
        for (const d of found) {
          const truth = sheet.spreads
            .map((s) => s.data)
            .reduce((a, b) =>
              cornerError(d.quad, b, 1, 1, true) <
              cornerError(d.quad, a, 1, 1, true)
                ? b
                : a,
            );
          expect(uncoveredFields(d.quad, truth)).toEqual([]);
        }
      }, 60_000);
    }
});

describe('a glare over the MRZ of one passport of the A4 sheet', () => {
  for (const glare of [0.08, 0.15])
    for (const onTable of [false, true])
      it(`${Math.round(glare * 100)} % of the page width, ${onTable ? 'on a dark table' : 'flatbed'}: both pages are still offered`, async () => {
        const { sheet, found } = await (onTable ? darkTable : flatbed)([
          { dataLeft: false, skew: 1.1, at: [1250, 880], glare },
          { dataLeft: true, skew: -0.8, at: [1226, 2620] },
        ]);
        expect(found).toHaveLength(2);
        expect(
          initialFraming(sheet.raster.w, sheet.raster.h, found, 'passport')
            .kind,
        ).toBe('choose');
      }, 60_000);

  const lost: readonly [string, Partial<SpreadSpec>, boolean][] = [
    ['20 % glare, flatbed', { glare: 0.2 }, false],
    ['70 % glare, flatbed', { glare: 0.7 }, false],
    ['40 % glare, flatbed', { glare: 0.4 }, false],
    ['a blur of radius 10 (sigma 5), flatbed', { blur: 5 }, false],
    ['20 % glare, dark table', { glare: 0.2 }, true],
  ];
  for (const [label, extra, onTable] of lost)
    it(`${label}: a page that cannot be read never leaves the other one framed without a question`, async () => {
      const { sheet, found } = await (onTable ? darkTable : flatbed)([
        { dataLeft: false, skew: 1.1, at: [1250, 880], ...extra },
        { dataLeft: true, skew: -0.8, at: [1226, 2620] },
      ]);
      expect(found.length).toBeGreaterThan(0);
      expect(found.every((d) => d.rough)).toBe(true);
      const framing = initialFraming(
        sheet.raster.w,
        sheet.raster.h,
        found,
        'passport',
      );
      expect(needsCheck(framing)).toBe(true);
    }, 90_000);

  it('the same sheet with both pages readable is not rough on the flatbed', async () => {
    const { found } = await flatbed();
    expect(found).toHaveLength(2);
    expect(found.some((d) => d.rough)).toBe(false);
  }, 60_000);
});

describe('pages found by looking again inside a sheet are marked for a check', () => {
  it('two pages on the dark table both come back rough, and the framing asks about the first', async () => {
    const { sheet, found } = await darkTable();
    expect(found).toHaveLength(2);
    expect(found.every((d) => d.rough)).toBe(true);
    const framing = initialFraming(
      sheet.raster.w,
      sheet.raster.h,
      found,
      'passport',
    );
    expect(framing.kind).toBe('choose');
    expect(needsCheck(framing)).toBe(true);
  }, 60_000);

  it('the sheet on a dark table: the pages come back rough, and a lone one asks for its corners to be checked', async () => {
    const { sheet, found } = await darkTable([
      { dataLeft: false, skew: 1.1, at: [1250, 1700] },
    ]);
    expect(found).toHaveLength(1);
    expect(found[0]!.rough).toBe(true);
    expect(
      needsCheck(
        initialFraming(sheet.raster.w, sheet.raster.h, found, 'passport'),
      ),
    ).toBe(true);
  }, 60_000);
});
