import type { Raster } from '../image/pixels';
import { shapeOf, type DocKind, type Shape } from './document';
import { rectifiedRatio } from './detect/aspect';
import { findLines } from './detect/hough';
import { blur, downscale, edgeMap, type Working } from './detect/image';
import type { EdgeMap } from './detect/hough';
import { polygonArea, quadCandidates } from './detect/quads';
import { snapToAspect } from './detect/expand';
import { extendsSameCard } from './detect/extends';
import {
  MRZ_LOOSE_SCORE,
  MRZ_MIN_SCORE,
  bandScore,
  looseScore,
  withMrzBand,
} from './data-page';
import { solveHomography, warpToSize } from './homography';
import { refineQuad } from './detect/refine';
import {
  COARSE,
  CONTRAST,
  FINE,
  samplesOf,
  sideSupport,
  type Sampling,
  type Support,
} from './detect/support';
import type { Point, Quad } from './quad';

export interface Detection {
  /** Source pixels, clockwise from the card's top-left (see `uprightOrder`). */
  readonly quad: Quad;
  /** 0..1; the frame screen trusts values from `TRUSTED_CONFIDENCE`. */
  readonly confidence: number;
  /** A less sure frame: found by looking again inside a sheet, or the other page of a pair was dropped, so the person is asked to check the corners. */
  readonly rough?: boolean;
}

export const TRUSTED_CONFIDENCE = 0.6;

const AREA_RANGE = [0.03, 0.95] as const;
const MIN_CONFIDENCE = 0.5;
const MIN_WEAKEST_SIDE = 0.45;
const MAX_LINES = 48;
const MAX_SCORED = 3000;
const NEAR_SAME = 0.95;
const MAX_REFINED = 30;
const EDGE_FLOOR = 4;
const PATTERN_OVERLAP = [0.2, 0.8] as const;
const PATTERN_SIZE = 0.1;
const PATTERN_COPIES = 2;
const PATTERN_PENALTY = 0.6;
const EXPAND_KEEPS = 0.95;
const OUTER_GAIN = 1.03;
const OUTER_SLACK = 0.25;
const NEIGHBOUR_GAP = 0.02;
/** Confidence lost per share of a side left without an edge, beyond what rounded corners and glare explain. */
const GAP_PENALTY = 2;
const GAP_FORGIVEN = 0.04;
const MIN_EDGE = 1.5;
const FAINT_PER_NOISE = 6;
const MIN_CONTRAST = 3;
const CONTRAST_PER_NOISE = 0.3;
const EDGE_KEEP = 0.92;
const DUPLICATE_OVERLAP = 0.5;
const aspectRange = ({ aspect, tolerance }: Shape) =>
  [aspect * (1 - tolerance), aspect * (1 + tolerance)] as const;

const percentile = (values: Float32Array, p: number): number =>
  Float32Array.from(values).sort()[
    Math.min(values.length - 1, Math.floor(p * values.length))
  ]!;

const rotated = (q: Quad, start: number) =>
  [0, 1, 2, 3].map((k) => q[(start + k) % 4]!) as unknown as Quad;

const sideLength = (q: Quad, i: number) =>
  Math.hypot(q[(i + 1) % 4]!.x - q[i]!.x, q[(i + 1) % 4]!.y - q[i]!.y);

/**
 * Starts the clockwise order so the first edge is a long side: the upper one,
 * or, for a card lying on its side, the left one (the card's top faces left,
 * so a quarter turn counter-clockwise reads upright).
 */
export function uprightOrder(q: Quad): Quad {
  const long =
    sideLength(q, 0) + sideLength(q, 2) >= sideLength(q, 1) + sideLength(q, 3);
  const a = rotated(q, long ? 0 : 1);
  const b = rotated(q, long ? 2 : 3);
  const lying = Math.abs(a[1].y - a[0].y) > Math.abs(a[1].x - a[0].x);
  const [sa, sb] = lying
    ? [a[0].x + a[1].x, b[0].x + b[1].x]
    : [a[0].y + a[1].y, b[0].y + b[1].y];
  return sa <= sb ? a : b;
}

const aspectFit = (ratio: number, { aspect, tolerance }: Shape) => {
  const d = Math.abs(ratio - aspect) / aspect;
  return Math.max(0, 1 - 0.9 * (d / tolerance) ** 2);
};

/** The bounding boxes of two quads are closer than a small share of their size, or overlap. */
function touches(a: Quad, b: Quad): boolean {
  const [ax0, ay0, ax1, ay1] = bounds(a);
  const [bx0, by0, bx1, by1] = bounds(b);
  const margin = NEIGHBOUR_GAP * Math.max(ax1 - ax0, ay1 - ay0);
  return (
    ax0 < bx1 + margin &&
    bx0 < ax1 + margin &&
    ay0 < by1 + margin &&
    by0 < ay1 + margin
  );
}

function bounds(q: Quad) {
  const xs = q.map((p) => p.x);
  const ys = q.map((p) => p.y);
  return [
    Math.min(...xs),
    Math.min(...ys),
    Math.max(...xs),
    Math.max(...ys),
  ] as const;
}

function overlap(a: Quad, b: Quad): number {
  const [ax0, ay0, ax1, ay1] = bounds(a);
  const [bx0, by0, bx1, by1] = bounds(b);
  const w = Math.min(ax1, bx1) - Math.max(ax0, bx0);
  const h = Math.min(ay1, by1) - Math.max(ay0, by0);
  if (w <= 0 || h <= 0) return 0;
  const inter = w * h;
  return (
    inter / ((ax1 - ax0) * (ay1 - ay0) + (bx1 - bx0) * (by1 - by0) - inter)
  );
}

/** `inner` lies inside `outer`'s bounding box (with a little slack). */
function inside(inner: Quad, outer: Quad): boolean {
  const [x0, y0, x1, y1] = bounds(outer);
  const slack = 0.02 * Math.max(x1 - x0, y1 - y0);
  return inner.every(
    (p) =>
      p.x >= x0 - slack &&
      p.x <= x1 + slack &&
      p.y >= y0 - slack &&
      p.y <= y1 + slack,
  );
}

const strength = (support: Support): number => {
  const solid = Math.max(
    0,
    1 - GAP_PENALTY * Math.max(0, support.gap - GAP_FORGIVEN),
  );
  const evidence =
    support.weakest < MIN_WEAKEST_SIDE
      ? 0
      : 0.5 * support.weakest + 0.5 * support.mean;
  return evidence * solid;
};

/**
 * For a passport, the faint-edge reading (low contrast, flat ground only) cannot see
 * the edge against the facing page of a booklet; the ordinary contrast can, so the better of the two counts.
 */
function bestSupport(
  img: Working,
  quad: Quad,
  sampling: Sampling,
  shape: Shape,
): Support {
  const samples = samplesOf(img, quad, sampling);
  const faint = sideSupport(img, quad, sampling, samples);
  if (!shape.bookletSeam || sampling.contrast >= CONTRAST) return faint;
  const plain = sideSupport(
    img,
    quad,
    { ...sampling, contrast: CONTRAST },
    samples,
  );
  return strength(plain) > strength(faint) ? plain : faint;
}

/** What a quad would score with every side fully on an edge. */
function bestPossible(quad: Quad, img: Working, shape: Shape): number {
  const fit = aspectFit(rectifiedRatio(quad, img.w, img.h), shape);
  const area = polygonArea(quad) / (img.w * img.h);
  return fit * (0.85 + 0.15 * Math.sqrt(area));
}

export function scoreQuad(
  quad: Quad,
  img: Working,
  sampling: Sampling = FINE,
  shape: Shape = shapeOf('dni'),
): Detection {
  return {
    quad,
    confidence:
      strength(bestSupport(img, quad, sampling, shape)) *
      bestPossible(quad, img, shape),
  };
}

/**
 * Rows of text, stripes or tiles make many same-size rectangles shifted
 * against each other; a card is alone in its place. Those lose their credit.
 */
function repeatedPattern(d: Detection, all: readonly Detection[]): boolean {
  const size = polygonArea(d.quad);
  const copies = all.filter((o) => {
    if (o === d) return false;
    const shared = overlap(o.quad, d.quad);
    return (
      shared > PATTERN_OVERLAP[0] &&
      shared < PATTERN_OVERLAP[1] &&
      Math.abs(polygonArea(o.quad) - size) <= PATTERN_SIZE * size
    );
  });
  return copies.length >= PATTERN_COPIES;
}

/**
 * A line under a header or a printed frame can look like the card's edge. When
 * a bigger quad of the same card is about as well supported, it is the card.
 */
function outermost(found: readonly Detection[]): Detection[] {
  return found.map((d) => {
    const bigger = found
      .filter(
        (o) =>
          o !== d &&
          polygonArea(o.quad) > OUTER_GAIN * polygonArea(d.quad) &&
          o.confidence >= d.confidence - OUTER_SLACK &&
          extendsSameCard(o.quad, d.quad) &&
          !found.some((x) => x !== d && x !== o && touches(o.quad, x.quad)),
      )
      .sort((p, q) => polygonArea(q.quad) - polygonArea(p.quad))[0];
    return bigger ?? d;
  });
}

/** Keeps the best of each group of near-identical quads. */
function withoutRepeats(found: readonly Detection[]): Detection[] {
  const kept: Detection[] = [];
  for (const d of found) {
    if (kept.every((k) => overlap(k.quad, d.quad) < NEAR_SAME)) kept.push(d);
  }
  return kept;
}

/**
 * Keeps one of any cards that overlap or nest, since a card never holds
 * another card: the best one, except that a trusted card holding a better
 * inner shape wins over it (the inner one is its photo or a printed frame).
 */
export function distinct(found: readonly Detection[]): Detection[] {
  let kept: Detection[] = [];
  for (const d of found) {
    const clash = kept.some(
      (k) =>
        overlap(k.quad, d.quad) >= DUPLICATE_OVERLAP || inside(d.quad, k.quad),
    );
    if (clash) continue;
    const held = kept.filter((k) => inside(k.quad, d.quad));
    if (held.length === 0) kept.push(d);
    else if (d.confidence >= TRUSTED_CONFIDENCE)
      kept = [...kept.filter((k) => !held.includes(k)), d];
  }
  return kept;
}

const scaled = (q: Quad, k: number): Quad =>
  q.map((p): Point => ({ x: p.x * k, y: p.y * k })) as unknown as Quad;

/**
 * How noisy the picture is: the median gradient. A flat scanned page has next
 * to none, a table or a plaid cloth a lot, and what counts as an edge follows.
 */
const noiseOf = (edges: EdgeMap) => percentile(edges.mag, 0.5);
const contrastFor = (noise: number) =>
  Math.min(
    CONTRAST,
    Math.max(MIN_CONTRAST, MIN_CONTRAST + CONTRAST_PER_NOISE * noise),
  );
const FLAT_PAGE = 2;
const BORDER_WIDTH = 0.02;
const UNIFORM_BORDER = 6;

/** A scanned page is one colour out to its edges; a card cropped to its edges is not. */
function hasUniformBorder(img: Working): boolean {
  const band = Math.max(2, Math.round(BORDER_WIDTH * Math.min(img.w, img.h)));
  const samples: number[][] = [[], [], []];
  for (let y = 0; y < img.h; y += 2) {
    for (let x = 0; x < img.w; x += 2) {
      if (x >= band && x < img.w - band && y >= band && y < img.h - band)
        continue;
      for (let k = 0; k < 3; k++)
        samples[k]!.push(img.rgb[(y * img.w + x) * 3 + k]!);
    }
  }
  return samples.every((values) => {
    const mean = values.reduce((s, v) => s + v, 0) / values.length;
    const spread = Math.sqrt(
      values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length,
    );
    return spread < UNIFORM_BORDER;
  });
}

/** Edge strengths to look for lines at: the strong ones, plus faint ones on a flat page. */
function thresholdsFor(
  edges: EdgeMap,
  noise: number,
  uniformBorder: boolean,
): number[] {
  const strong = Math.max(EDGE_FLOOR, percentile(edges.mag, EDGE_KEEP));
  return noise < FLAT_PAGE && uniformBorder
    ? [strong, Math.max(MIN_EDGE, FAINT_PER_NOISE * noise)]
    : [strong];
}

function findCandidates(
  img: Working,
  edges: EdgeMap,
  noise: number,
  shape: Shape,
): Quad[] {
  const lines = thresholdsFor(edges, noise, hasUniformBorder(img)).flatMap(
    (threshold) =>
      findLines(edges, threshold, MAX_LINES, 0.04 * Math.min(img.w, img.h)),
  );
  return quadCandidates(lines, img.w, img.h, aspectRange(shape), AREA_RANGE)
    .sort((a, b) => b.votes - a.votes)
    .slice(0, MAX_SCORED)
    .map((c) => c.corners);
}

/** Refines a quad onto its edges, then to the document's aspect when an inner line was taken for an edge and that is no worse. */
function settled(
  quad: Quad,
  img: Working,
  sampling: Sampling,
  shape: Shape,
): Detection {
  const tight = scoreQuad(refineQuad(img, quad), img, sampling, shape);
  const snapped = scoreQuad(
    snapToAspect(img, tight.quad, shape.aspect),
    img,
    sampling,
    shape,
  );
  return snapped.confidence >= EXPAND_KEEPS * tight.confidence &&
    polygonArea(snapped.quad) > polygonArea(tight.quad)
    ? snapped
    : tight;
}

/** Cards (or, for a passport, data pages) found in the image, best first; empty when there is none. */
export function detectCards(
  r: Raster,
  kind: DocKind = 'dni',
): readonly Detection[] {
  const { pages, all, raw } = scan(r, kind);
  if (kind !== 'passport') return pages;
  const unbanded = all.filter((d) => bandScore(r, d.quad) < MRZ_MIN_SCORE);
  const sheet = unbanded.find(
    (d) => longSide(d.quad) >= SHEET_MIN_SHARE * Math.max(r.w, r.h),
  );
  if (sheet) {
    const inner = pagesInside(r, sheet.quad);
    return inner.length > 0 ? inner.map(roughly) : pages;
  }
  const biggest = Math.max(0, ...pages.map((d) => polygonArea(d.quad)));
  const spread = unbanded.find(
    (d) =>
      polygonArea(d.quad) >= SPREAD_MIN_AREA * biggest &&
      !pages.some((p) => inside(p.quad, d.quad)),
  );
  if (spread) {
    const more = pagesInside(r, spread.quad);
    if (more.length > 0)
      return withMrzBand(
        r,
        distinct(
          [...pages, ...more].sort((a, b) => b.confidence - a.confidence),
        ),
      ).map(roughly);
    return pages.length > 0 ? pages.map(roughly) : pages;
  }
  if (pages.some((d) => bandScore(r, d.quad) < MRZ_MIN_SCORE))
    return pages.map(roughly);
  const lost = raw.some(
    (d) =>
      bandScore(r, d.quad) < MRZ_MIN_SCORE &&
      polygonArea(d.quad) < SPREAD_MIN_AREA * biggest &&
      looseScore(r, d.quad) >= MRZ_LOOSE_SCORE &&
      pages.every((p) => overlap(p.quad, d.quad) < DUPLICATE_OVERLAP),
  );
  return lost && pages.length > 0 ? pages.map(roughly) : pages;
}

const roughly = (d: Detection): Detection => ({ ...d, rough: true });

/** A candidate this much smaller than the photo, or one that has data-page lines, is not a sheet holding passports. */
const SHEET_MIN_SHARE = 0.75;
/** An open spread is two pages: a candidate this many times the area of the pages found may hold one the first look missed. */
const SPREAD_MIN_AREA = 1.6;
const longSide = (q: Quad) => Math.max(side(q[0], q[1]), side(q[0], q[3]));
const INNER_MAX_SIDE = 1600;
const INNER_MAX_SHARE = 0.8;
const INNER_MARGIN = 0.06;
const RING = 3;

const median = (v: number[]) => v.sort((a, b) => a - b)[v.length >> 1]!;

/** `flat` set in a margin of its own edge colour, so a page that reaches its edge still has one to be seen against. */
function withMargin(flat: Raster, m: number): Raster {
  const [w, h] = [flat.w + 2 * m, flat.h + 2 * m];
  const ring: number[][] = [[], [], []];
  for (let y = 0; y < flat.h; y++)
    for (let x = 0; x < flat.w; x++)
      if (x < RING || y < RING || x >= flat.w - RING || y >= flat.h - RING)
        for (let k = 0; k < 3; k++)
          ring[k]!.push(flat.data[(y * flat.w + x) * 4 + k]!);
  const fill = ring.map(median);
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++)
    data.set([fill[0]!, fill[1]!, fill[2]!, 255], i * 4);
  for (let y = 0; y < flat.h; y++)
    data.set(
      flat.data.subarray(y * flat.w * 4, (y + 1) * flat.w * 4),
      ((y + m) * w + m) * 4,
    );
  return { w, h, data };
}

const side = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** The corners started at the edge that runs most across the photo, so the straightened sheet keeps the way up it has there. */
function asLying(q: Quad): Quad {
  const across = Math.abs(q[1].x - q[0].x) >= Math.abs(q[1].y - q[0].y);
  return across ? q : (rotated(q, 1) as Quad);
}

/**
 * Data pages found inside `outer` once it is straightened and looked at on its
 * own, where its border is flat and faint page edges show: the pages of a
 * sheet that carries passports, which a photo of it makes hard to see.
 */
function pagesInside(r: Raster, found: Quad): Detection[] {
  const outer = asLying(found);
  const [w, h] = [
    (side(outer[0], outer[1]) + side(outer[3], outer[2])) / 2,
    (side(outer[0], outer[3]) + side(outer[1], outer[2])) / 2,
  ];
  const k = Math.min(1, INNER_MAX_SIDE / Math.max(w, h));
  const [iw, ih] = [Math.round(w * k), Math.round(h * k)];
  const m = Math.round(INNER_MARGIN * Math.max(iw, ih));
  const flat = withMargin(warpToSize(r, outer, iw, ih), m);
  const back = solveHomography(
    [
      { x: 0, y: 0 },
      { x: iw - 1, y: 0 },
      { x: iw - 1, y: ih - 1 },
      { x: 0, y: ih - 1 },
    ],
    outer,
  );
  const toPhoto = (q: Point): Point => {
    const p = { x: q.x - m, y: q.y - m };
    const d = back[6]! * p.x + back[7]! * p.y + back[8]!;
    return {
      x: (back[0]! * p.x + back[1]! * p.y + back[2]!) / d,
      y: (back[3]! * p.x + back[4]! * p.y + back[5]!) / d,
    };
  };
  return scan(flat, 'passport')
    .pages.filter(
      (d) =>
        bandScore(flat, d.quad) >= MRZ_MIN_SCORE &&
        polygonArea(d.quad) < INNER_MAX_SHARE * iw * ih,
    )
    .map((d) => ({
      confidence: d.confidence,
      quad: uprightOrder(d.quad.map(toPhoto) as unknown as Quad),
    }));
}

/** The pages found, and, for a passport, every candidate before the machine-readable lines were asked for. */
function scan(
  r: Raster,
  kind: DocKind,
): {
  pages: readonly Detection[];
  all: readonly Detection[];
  raw: readonly Detection[];
} {
  const shape = shapeOf(kind);
  const img = blur(downscale(r));
  const edges = edgeMap(img);
  const noise = noiseOf(edges);
  const contrast = contrastFor(noise);
  const coarse = findCandidates(img, edges, noise, shape)
    .filter((q) => bestPossible(q, img, shape) >= 0.8 * MIN_CONFIDENCE)
    .map((q) => scoreQuad(q, img, { ...COARSE, contrast }, shape))
    .filter((d) => d.confidence >= 0.8 * MIN_CONFIDENCE)
    .sort((a, b) => b.confidence - a.confidence);
  const promising = withoutRepeats(coarse).slice(0, MAX_REFINED);
  const refined = promising
    .map((d) => settled(d.quad, img, { ...FINE, contrast }, shape))
    .filter((d) => d.confidence >= MIN_CONFIDENCE)
    .map((d, _, all) =>
      repeatedPattern(d, all)
        ? { ...d, confidence: d.confidence * PATTERN_PENALTY }
        : d,
    )
    .filter((d) => d.confidence >= MIN_CONFIDENCE)
    .sort((a, b) => b.confidence - a.confidence);
  const inSource = refined.map((d) => ({
    ...d,
    quad: scaled(d.quad, img.scale),
  }));
  const finish = (list: readonly Detection[]) =>
    distinct(outermost(list).sort((a, b) => b.confidence - a.confidence)).map(
      (d) => ({
        quad: uprightOrder(d.quad),
        confidence: d.confidence,
      }),
    );
  return {
    pages: finish(
      kind === 'passport' ? withMrzBand(r, inSource, uprightOrder) : inSource,
    ),
    all: kind === 'passport' ? finish(inSource) : [],
    raw: inSource.map((d) => ({ ...d, quad: uprightOrder(d.quad) })),
  };
}
