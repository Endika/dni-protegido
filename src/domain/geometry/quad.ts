export type Point = { x: number; y: number };
/** Corners in order: top-left, top-right, bottom-right, bottom-left. */
export type Quad = readonly [Point, Point, Point, Point];

export type QuadVerdict =
  { ok: true } | { ok: false; reason: 'crossed' | 'too-small' };

const MIN_AREA_RATIO = 0.03;

function cross(a: Point, b: Point, c: Point): number {
  return (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
}

function isConvex(q: Quad): boolean {
  const turns = q.map((p, i) => cross(p, q[(i + 1) % 4]!, q[(i + 2) % 4]!));
  return turns.every((t) => t > 0);
}

export function area(q: Quad): number {
  let s = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i]!;
    const b = q[(i + 1) % 4]!;
    // Stryker disable next-line AssignmentOperator: the sign of the sum goes away in the absolute value below
    s += a.x * b.y - b.x * a.y;
  }
  return Math.abs(s) / 2;
}

export function validateQuad(q: Quad, imgW: number, imgH: number): QuadVerdict {
  if (!isConvex(q)) return { ok: false, reason: 'crossed' };
  if (area(q) < MIN_AREA_RATIO * imgW * imgH)
    return { ok: false, reason: 'too-small' };
  return { ok: true };
}

/** The quad with its corners renamed a quarter turn clockwise `n` times: the card reads turned that way. */
export function turnedQuad(q: Quad, n: number): Quad {
  return [0, 1, 2, 3].map((k) => q[(k - (n % 4) + 4) % 4]!) as unknown as Quad;
}
