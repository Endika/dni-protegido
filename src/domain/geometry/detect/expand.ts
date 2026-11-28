import type { Point, Quad } from '../quad';
import type { Working } from './image';
import { edgeStrength, meet, type Side } from './refine';

const lengthOf = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);

function outward(a: Point, b: Point): Point {
  const len = lengthOf(a, b);
  return { x: (b.y - a.y) / len, y: -(b.x - a.x) / len };
}

const SNAP_TOLERANCE = 0.015;
const SNAP_REACH = 0.08;
const MIN_STRENGTH = 8;
/** The edge to move to must be at least this strong next to the median of the card's other three. */
const LIKE_OTHERS = 0.3;

const sideOf = (q: Quad, i: number): Side => ({ a: q[i]!, b: q[(i + 1) % 4]! });

/** The quad with side `i` slid `k` pixels outward. */
function slid(q: Quad, i: number, k: number): Quad {
  const { a, b } = sideOf(q, i);
  const n = outward(a, b);
  const moved: Side[] = [0, 1, 2, 3].map((j) =>
    j === i
      ? {
          a: { x: a.x + k * n.x, y: a.y + k * n.y },
          b: { x: b.x + k * n.x, y: b.y + k * n.y },
        }
      : sideOf(q, j),
  );
  return q.map((_, j) =>
    meet(moved[(j + 3) % 4]!, moved[j]!),
  ) as unknown as Quad;
}

/**
 * A card (or data page) has exactly `aspect`. When a quad is a little short in one direction, the
 * missing length is an inner line taken for an edge: of the two sides that
 * bound that direction, the one with an edge at the missing distance moves out.
 */
export function snapToAspect(img: Working, q: Quad, aspect: number): Quad {
  const across: [number, number] = [
    (lengthOf(q[0], q[1]) + lengthOf(q[3], q[2])) / 2,
    (lengthOf(q[1], q[2]) + lengthOf(q[0], q[3])) / 2,
  ];
  const [small, large]: [0 | 1, 0 | 1] =
    across[0] <= across[1] ? [0, 1] : [1, 0];
  const ratio = across[large] / across[small];
  if (Math.abs(ratio - aspect) / aspect <= SNAP_TOLERANCE) return q;
  const growSmall = ratio > aspect;
  const missing = growSmall
    ? across[large] / aspect - across[small]
    : across[small] * aspect - across[large];
  if (missing <= 0 || missing > SNAP_REACH * across[small]) return q;
  // `across[0]` is the length of sides 0 and 2, which bound direction 1 (and vice versa).
  const bounding = (growSmall ? small : large) === 0 ? [1, 3] : [0, 2];
  const strength = (i: number) =>
    edgeStrength(img, sideOf(q, i), missing, missing);
  const best =
    strength(bounding[0]!) >= strength(bounding[1]!)
      ? bounding[0]!
      : bounding[1]!;
  const others = [0, 1, 2, 3].filter((i) => i !== best);
  const usual = [
    ...others.map((i) => edgeStrength(img, sideOf(q, i), 0, 0)),
  ].sort((a, b) => a - b)[1]!;
  return strength(best) >= Math.max(MIN_STRENGTH, LIKE_OTHERS * usual)
    ? slid(q, best, missing)
    : q;
}
