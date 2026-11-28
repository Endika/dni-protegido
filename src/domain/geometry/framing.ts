import {
  TRUSTED_CONFIDENCE,
  uprightOrder,
  type Detection,
} from './detect-card';
import { aspectOf, type DocKind } from './document';
import { area, type Quad } from './quad';

/**
 * How the corners were first placed:
 * `detected` one card found, `choose` several found (the user taps one),
 * `edges` the photo is already cropped to the card, `manual` nothing found.
 */
export type FramingKind = 'detected' | 'choose' | 'edges' | 'manual';

export interface Framing {
  readonly kind: FramingKind;
  readonly quad: Quad;
  /** Cards worth offering, best first; at least two when `kind` is `choose`. */
  readonly candidates: readonly Detection[];
  /** The page framed (the first offered one, or the one picked) is a less sure frame: the person is asked to check the corners before going on. */
  readonly rough?: boolean;
}

const INSET = 0.1;
const CROPPED_ASPECT_TOLERANCE = 0.05;
const BORDER_COVERAGE = 0.9;
/** In a photo already cropped to a card's shape, a card smaller than this share of it is print on the card, not a card. */
const INNER_CARD_MIN = 0.15;

export function insetQuad(w: number, h: number): Quad {
  const x0 = w * INSET;
  const x1 = w * (1 - INSET);
  const y0 = h * INSET;
  const y1 = h * (1 - INSET);
  return [
    { x: x0, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: x0, y: y1 },
  ];
}

export function edgesQuad(w: number, h: number): Quad {
  return uprightOrder([
    { x: 0, y: 0 },
    { x: w, y: 0 },
    { x: w, y: h },
    { x: 0, y: h },
  ]);
}

const isCardShaped = (w: number, h: number, kind?: DocKind) => {
  const aspect = aspectOf(kind);
  const strayed = Math.abs(Math.max(w, h) / Math.min(w, h) - aspect) / aspect;
  // Stryker disable next-line EqualityOperator: no float ratio lands exactly on 0.05 of either aspect, so < and <= agree
  return strayed <= CROPPED_ASPECT_TOLERANCE;
};

export const centreOf = (q: Quad) => ({
  x: q.reduce((sum, p) => sum + p.x, 0) / 4,
  y: q.reduce((sum, p) => sum + p.y, 0) / 4,
});

const tall = (q: Quad) =>
  Math.max(...q.map((p) => p.y)) - Math.min(...q.map((p) => p.y));

/** Top row first, then left to right: the front is the one a person reads first. */
function inReadingOrder(found: readonly Detection[]): Detection[] {
  return [...found].sort((a, b) => {
    const [ca, cb] = [centreOf(a.quad), centreOf(b.quad)];
    const sameRow =
      Math.abs(ca.y - cb.y) < 0.5 * Math.min(tall(a.quad), tall(b.quad));
    return sameRow ? ca.x - cb.x : ca.y - cb.y;
  });
}

/** Where the corners start, given what the detector found in a `w` × `h` photo. */
export function initialFraming(
  w: number,
  h: number,
  found: readonly Detection[],
  kind?: DocKind,
): Framing {
  const cropped = isCardShaped(w, h, kind);
  const candidates = inReadingOrder(
    found.filter(
      (d) =>
        d.confidence >= TRUSTED_CONFIDENCE &&
        (!cropped || area(d.quad) >= INNER_CARD_MIN * w * h),
    ),
  );
  const best = candidates[0];
  const coversImage = best && area(best.quad) >= BORDER_COVERAGE * w * h;
  if (cropped && (!best || coversImage)) {
    return { kind: 'edges', quad: edgesQuad(w, h), candidates: [] };
  }
  if (!best) return { kind: 'manual', quad: insetQuad(w, h), candidates: [] };
  return {
    kind: candidates.length > 1 ? 'choose' : 'detected',
    quad: best.quad,
    candidates,
    ...(best.rough && { rough: true }),
  };
}

/** Corners nobody found, or found less surely: the person checks them before the page is trusted. */
export const needsCheck = (framing: Framing): boolean =>
  framing.kind === 'manual' || framing.rough === true;
