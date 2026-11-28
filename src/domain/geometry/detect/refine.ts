import type { Point, Quad } from '../quad';
import { colourAt, type Working } from './image';

const REACHES = [1, 2.5] as const;
const CAP = 60;
const TIE_BREAK = 0.05;
const ENDS = 0.1;
const STEP = 2;
const PASSES = [
  { range: 5, step: 1 },
  { range: 1, step: 0.5 },
] as const;

export interface Side {
  a: Point;
  b: Point;
}

const along = (s: Side, t: number): Point => ({
  x: s.a.x + (s.b.x - s.a.x) * t,
  y: s.a.y + (s.b.y - s.a.y) * t,
});

function normalOf(s: Side): Point {
  const len = Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y);
  return { x: (s.b.y - s.a.y) / len, y: -(s.b.x - s.a.x) / len };
}

export function edgeStrength(
  img: Working,
  side: Side,
  da: number,
  db: number,
): number {
  const n = normalOf(side);
  const count = Math.max(
    4,
    Math.floor(
      (Math.hypot(side.b.x - side.a.x, side.b.y - side.a.y) * (1 - 2 * ENDS)) /
        STEP,
    ),
  );
  const inner = new Float32Array(3);
  const outer = new Float32Array(3);
  let sum = 0;
  for (let s = 0; s < count; s++) {
    const t = ENDS + ((1 - 2 * ENDS) * (s + 0.5)) / count;
    const shift = da + (db - da) * t;
    const p = along(side, t);
    for (const reach of REACHES) {
      colourAt(
        img,
        p.x + (shift - reach) * n.x,
        p.y + (shift - reach) * n.y,
        inner,
      );
      colourAt(
        img,
        p.x + (shift + reach) * n.x,
        p.y + (shift + reach) * n.y,
        outer,
      );
      sum += Math.min(
        CAP,
        Math.hypot(
          inner[0]! - outer[0]!,
          inner[1]! - outer[1]!,
          inner[2]! - outer[2]!,
        ),
      );
    }
  }
  return sum / count;
}

/** Breaks ties on a flat edge in favour of the line that moves and tilts least. */
const drift = (da: number, db: number) =>
  TIE_BREAK * (Math.abs(da - db) + 0.5 * (Math.abs(da) + Math.abs(db)));

function bestShift(img: Working, side: Side): Side {
  const n = normalOf(side);
  let best = { da: 0, db: 0 };
  for (const { range, step } of PASSES) {
    let top = -1;
    const centre = best;
    for (let da = -range; da <= range; da += step) {
      for (let db = -range; db <= range; db += step) {
        const cand = { da: centre.da + da, db: centre.db + db };
        const v =
          edgeStrength(img, side, cand.da, cand.db) - drift(cand.da, cand.db);
        if (v > top) {
          top = v;
          best = cand;
        }
      }
    }
  }
  return {
    a: { x: side.a.x + best.da * n.x, y: side.a.y + best.da * n.y },
    b: { x: side.b.x + best.db * n.x, y: side.b.y + best.db * n.y },
  };
}

export function meet(s: Side, t: Side): Point {
  const d1 = { x: s.b.x - s.a.x, y: s.b.y - s.a.y };
  const d2 = { x: t.b.x - t.a.x, y: t.b.y - t.a.y };
  const det = d1.x * d2.y - d1.y * d2.x;
  if (Math.abs(det) < 1e-9) return s.b;
  const k = ((t.a.x - s.a.x) * d2.y - (t.a.y - s.a.y) * d2.x) / det;
  return { x: s.a.x + d1.x * k, y: s.a.y + d1.y * k };
}

/** Slides each side of a clockwise quad onto the strongest nearby edge. */
export function refineQuad(img: Working, q: Quad): Quad {
  const sides = q.map((p, i) => bestShift(img, { a: p, b: q[(i + 1) % 4]! }));
  return q.map((_, i) =>
    meet(sides[(i + 3) % 4]!, sides[i]!),
  ) as unknown as Quad;
}
