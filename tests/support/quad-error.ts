import type { Quad } from '../../src/domain/geometry/quad';

/** Largest corner distance, as a share of the image diagonal. */
export function cornerError(
  found: Quad,
  truth: Quad,
  w: number,
  h: number,
  anyTurn = false,
): number {
  const turns = anyTurn ? [0, 1, 2, 3] : [0];
  const diagonal = Math.hypot(w, h);
  return Math.min(
    ...turns.map(
      (s) =>
        Math.max(
          ...truth.map((p, i) => {
            const q = found[(i + s) % 4]!;
            return Math.hypot(p.x - q.x, p.y - q.y);
          }),
        ) / diagonal,
    ),
  );
}
