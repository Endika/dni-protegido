import type { Point, Quad } from '../quad';
import { colourAt, type Working } from './image';

const ENDS = 0.06;
const REACH = 3;

export interface Sampling {
  /** Pixels between samples along a side. */
  readonly step: number;
  /** Lateral offsets tried at each sample, to forgive a line that is a pixel or two off. */
  readonly slide: readonly number[];
  /** Smallest colour difference across an edge that counts as one. */
  readonly contrast: number;
}

export const CONTRAST = 7;
export const FINE: Sampling = {
  step: 2,
  slide: [-2, -1, 0, 1, 2],
  contrast: CONTRAST,
};
export const COARSE: Sampling = {
  step: 8,
  slide: [-2, -1, 0, 1, 2],
  contrast: CONTRAST,
};
const AGREEMENT = 0.5;

export interface Support {
  /** Weakest side: share of its length where inside and outside differ in a consistent way. */
  readonly weakest: number;
  readonly mean: number;
  /** Longest unsupported stretch of any side, as a share of that side. */
  readonly gap: number;
}

type Colour = Float32Array;

const normalOf = (from: Point, to: Point): Point => {
  const len = Math.hypot(to.x - from.x, to.y - from.y);
  return { x: (to.y - from.y) / len, y: -(to.x - from.x) / len };
};

/** Inside-minus-outside colour across the edge at `p`, taking the strongest of a few lateral slides. */
function acrossEdge(
  img: Working,
  p: Point,
  n: Point,
  scratch: readonly [Colour, Colour],
  out: Colour,
  slide: readonly number[],
  outside: Colour,
): number {
  const [a, b] = scratch;
  let best = -1;
  for (const o of slide) {
    colourAt(img, p.x + (o - REACH) * n.x, p.y + (o - REACH) * n.y, a);
    colourAt(img, p.x + (o + REACH) * n.x, p.y + (o + REACH) * n.y, b);
    const d = Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
    if (d > best) {
      best = d;
      for (let k = 0; k < 3; k++) {
        out[k] = a[k]! - b[k]!;
        outside[k] = b[k]!;
      }
    }
  }
  return best;
}

function sideSamples(img: Working, from: Point, to: Point, sampling: Sampling) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const n = normalOf(from, to);
  const count = Math.max(
    4,
    Math.floor((Math.hypot(dx, dy) * (1 - 2 * ENDS)) / sampling.step),
  );
  const scratch: [Colour, Colour] = [new Float32Array(3), new Float32Array(3)];
  return Array.from({ length: count }, (_, s) => {
    const t = ENDS + ((1 - 2 * ENDS) * (s + 0.5)) / count;
    const diff = new Float32Array(3);
    const outside = new Float32Array(3);
    const size = acrossEdge(
      img,
      { x: from.x + dx * t, y: from.y + dy * t },
      n,
      scratch,
      diff,
      sampling.slide,
      outside,
    );
    return { size, diff, outside };
  });
}

function supported(
  samples: ReturnType<typeof sideSamples>,
  contrast: number,
): boolean[] {
  const strong = samples.filter((s) => s.size >= contrast);
  const mean = [0, 1, 2].map((k) =>
    strong.reduce((sum, s) => sum + s.diff[k]!, 0),
  );
  const norm = Math.hypot(...mean) || 1;
  return samples.map((s) => {
    if (s.size < contrast) return false;
    const cos =
      (s.diff[0]! * mean[0]! + s.diff[1]! * mean[1]! + s.diff[2]! * mean[2]!) /
      (s.size * norm);
    return cos >= AGREEMENT;
  });
}

function longestRun(flags: readonly boolean[]): number {
  let best = 0;
  let run = 0;
  for (const ok of flags) {
    run = ok ? 0 : run + 1;
    best = Math.max(best, run);
  }
  return best / flags.length;
}

const FLAT_TOLERANCE = 60;

const median = (values: number[]) =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;

/**
 * A faint edge only counts when the ground outside the whole quad is one
 * colour, as a scanned page is: stripes of text around a block never are.
 */
function onFlatGround(all: ReturnType<typeof sideSamples>) {
  const ground = [0, 1, 2].map((k) => median(all.map((s) => s.outside[k]!)));
  return (samples: ReturnType<typeof sideSamples>) =>
    samples.map((s) => {
      const off = Math.hypot(
        ...[0, 1, 2].map((k) => s.outside[k]! - ground[k]!),
      );
      return off <= FLAT_TOLERANCE ? s : { ...s, size: 0 };
    });
}

/** Share of one side, from `from` to `to`, that lies on a consistent edge. */
export function sideShare(
  img: Working,
  from: Point,
  to: Point,
  sampling: Sampling,
): number {
  const flags = supported(
    sideSamples(img, from, to, sampling),
    sampling.contrast,
  );
  return flags.filter(Boolean).length / flags.length;
}

/** How much of each side of a clockwise quad lies on an edge between two different colours. */
export function sideSupport(img: Working, q: Quad, sampling = FINE): Support {
  const raw = q.map((p, i) => sideSamples(img, p, q[(i + 1) % 4]!, sampling));
  const checked =
    sampling.contrast < CONTRAST ? raw.map(onFlatGround(raw.flat())) : raw;
  const sides = checked.map((samples) => supported(samples, sampling.contrast));
  const shares = sides.map(
    (flags) => flags.filter(Boolean).length / flags.length,
  );
  return {
    weakest: Math.min(...shares),
    mean: shares.reduce((s, v) => s + v, 0) / 4,
    gap: Math.max(...sides.map(longestRun)),
  };
}
