import type { Point, Quad } from '../quad';

const SHARED = 0.015;

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** Distance from `p` to the infinite line through `a` and `b`, and how far past `b` (away from `a`) it lies. */
function alongLine(p: Point, a: Point, b: Point) {
  const len = dist(a, b);
  const ux = (b.x - a.x) / len;
  const uy = (b.y - a.y) / len;
  const off = Math.abs((p.x - a.x) * uy - (p.y - a.y) * ux);
  const past = (p.x - b.x) * ux + (p.y - b.y) * uy;
  return { off, past };
}

/**
 * `outer` is `inner` with one side moved outward: two adjacent corners are the
 * same, and the other two lie on the extensions of the sides they share.
 * What was taken for the edge was then a line inside the card.
 */
export function extendsSameCard(outer: Quad, inner: Quad): boolean {
  const tol =
    SHARED * Math.max(...inner.map((p, i) => dist(p, inner[(i + 1) % 4]!)));
  return [0, 1, 2, 3].some((i) => {
    const [a, b, c, d] = [0, 1, 2, 3].map((k) => inner[(i + k) % 4]!) as [
      Point,
      Point,
      Point,
      Point,
    ];
    // inner: a, b, c, d; outer shares c and d and replaces a, b.
    const [oa, ob, oc, od] = [0, 1, 2, 3].map((k) => outer[(i + k) % 4]!) as [
      Point,
      Point,
      Point,
      Point,
    ];
    if (dist(oc, c) > tol || dist(od, d) > tol) return false;
    const left = alongLine(oa, d, a);
    const right = alongLine(ob, c, b);
    return (
      left.off <= tol && right.off <= tol && left.past > tol && right.past > tol
    );
  });
}
