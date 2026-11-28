import type { Detection } from './detect-card';
import { warpToSize } from './homography';
import type { Raster } from '../image/pixels';

const W = 428;
const H = 301;
/** Rows of the two MRZ lines on the TD3 data page, as shares of its height (measured on the PRADO specimen). */
const BANDS = [
  [0.79, 0.855],
  [0.855, 0.92],
] as const;
const SIDE_MARGIN = 0.05;
const INK_BELOW_MEAN = 45;
/** Share of columns carrying ink in both lines; two full lines of print give about 0.6, a blank page 0. */
export const MRZ_MIN_SCORE = 0.35;
/**
 * Real lines run from one side of the page to the other and fill most of its width, with room
 * for a glare over a few characters. A sheet with two passports has them cover only part of it,
 * so that is what tells them apart.
 */
const MAX_FREE_END = 0.1;
const MAX_GAP = 0.2;
const MIN_COVERAGE = 0.55;
/** Under this coverage there is no sign of a band at all (a facing page, a spread). */
export const MRZ_LOOSE_SCORE = 0.25;

const luma = (r: Raster, i: number) =>
  0.299 * r.data[i]! + 0.587 * r.data[i + 1]! + 0.114 * r.data[i + 2]!;

/** Share of columns with print in both lines where the data page has its MRZ, and whether those lines reach both sides without a wide gap. */
function bandStats(
  raster: Raster,
  quad: Detection['quad'],
): { coverage: number; across: boolean } {
  const page = warpToSize(raster, quad, W, H);
  const rows = BANDS.map(([a, b]) => [Math.round(a * H), Math.round(b * H)]);
  const from = Math.round(SIDE_MARGIN * W);
  const to = Math.round((1 - SIDE_MARGIN) * W);
  const inked = rows.map(([y0, y1]) => {
    let sum = 0;
    for (let y = y0!; y < y1!; y++)
      for (let x = from; x < to; x++) sum += luma(page, (y * W + x) * 4);
    const mean = sum / ((y1! - y0!) * (to - from));
    const columns = new Uint8Array(W);
    for (let y = y0!; y < y1!; y++)
      for (let x = from; x < to; x++)
        if (luma(page, (y * W + x) * 4) < mean - INK_BELOW_MEAN) columns[x] = 1;
    return columns;
  });
  let [both, first, last, gap, widest] = [0, -1, -1, 0, 0];
  for (let x = from; x < to; x++) {
    if (inked[0]![x] && inked[1]![x]) {
      both++;
      if (first < 0) first = x;
      last = x;
      widest = Math.max(widest, gap);
      gap = 0;
    } else gap++;
  }
  const width = to - from;
  const across =
    both > 0 &&
    first - from <= MAX_FREE_END * width &&
    to - 1 - last <= MAX_FREE_END * width &&
    widest <= MAX_GAP * width;
  return { coverage: both / width, across };
}

/** How much two full-width lines of machine-readable print sit where the data page has them; 0 when they do not run across it. */
export function mrzScore(raster: Raster, quad: Detection['quad']): number {
  const { coverage, across } = bandStats(raster, quad);
  return across && coverage >= MIN_COVERAGE ? coverage : 0;
}

/** Whatever print sits where the lines would be, however little: a page whose band a glare broke still shows some. */
export const looseScore = (raster: Raster, quad: Detection['quad']): number =>
  Math.max(
    bandStats(raster, quad).coverage,
    bandStats(raster, turnedHalf(quad)).coverage,
  );

/** Whether an upright straightened page has its two machine-readable lines where a data page puts them. */
export function hasMrzBand(page: Raster): boolean {
  const { w, h } = page;
  return (
    mrzScore(page, [
      { x: 0, y: 0 },
      { x: w - 1, y: 0 },
      { x: w - 1, y: h - 1 },
      { x: 0, y: h - 1 },
    ]) >= MRZ_MIN_SCORE
  );
}

const turnedHalf = (q: Detection['quad']): Detection['quad'] => [
  q[2],
  q[3],
  q[0],
  q[1],
];

/** The MRZ score of a quad whichever way up its print lies: a page photographed upside down has its lines at the top. */
export const bandScore = (raster: Raster, quad: Detection['quad']): number =>
  Math.max(mrzScore(raster, quad), mrzScore(raster, turnedHalf(quad)));

const SLACK = 0.02;

const box = (q: Detection['quad']) => {
  const xs = q.map((p) => p.x);
  const ys = q.map((p) => p.y);
  return [
    Math.min(...xs),
    Math.min(...ys),
    Math.max(...xs),
    Math.max(...ys),
  ] as const;
};

/** `inner` lies inside the bounding box of `outer`, which is clearly the bigger of the two. */
function holds(outer: Detection['quad'], inner: Detection['quad']): boolean {
  const [x0, y0, x1, y1] = box(outer);
  const [a0, b0, a1, b1] = box(inner);
  const slack = SLACK * Math.max(x1 - x0, y1 - y0);
  return (
    a0 >= x0 - slack &&
    b0 >= y0 - slack &&
    a1 <= x1 + slack &&
    b1 <= y1 + slack &&
    (a1 - a0) * (b1 - b0) < 0.8 * (x1 - x0) * (y1 - y0)
  );
}

/**
 * Of the pages found, the ones that carry the machine-readable lines where a
 * data page has them: a facing page, a whole open spread or a sheet never does.
 * A page that holds another one with its own lines is no data page either: a
 * sheet with two passports on it can show lines in the band by chance, but
 * a data page never holds another data page.
 * `orient` puts a quad's corners in upright order first. When none does, nothing can be told apart and all stay, for the guards to judge.
 */
export function withMrzBand(
  raster: Raster,
  found: readonly Detection[],
  orient: (quad: Detection['quad']) => Detection['quad'] = (q) => q,
): readonly Detection[] {
  const banded = found.filter(
    (d) => bandScore(raster, orient(d.quad)) >= MRZ_MIN_SCORE,
  );
  if (banded.length === 0) return found;
  return banded.filter(
    (d) => !banded.some((o) => o !== d && holds(d.quad, o.quad)),
  );
}

/**
 * The pages with the machine-readable lines at the bottom, in the order given.
 * `detectCards` already offers only those; this keeps the rule for candidates that come another way.
 */
export function dataPageFirst(
  raster: Raster,
  found: readonly Detection[],
): readonly Detection[] {
  return found.length < 2 ? found : withMrzBand(raster, found);
}
