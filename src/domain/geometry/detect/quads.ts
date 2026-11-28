import type { Point, Quad } from '../quad';
import { rectifiedRatio } from './aspect';
import type { Line } from './hough';

const MAX_PARALLEL_SKEW = (36 * Math.PI) / 180;
const MIN_RIGHT_ANGLE = (55 * Math.PI) / 180;
const MIN_SEPARATION = 0.12;
const SLACK = 0.02;

const axisGap = (a: number, b: number) => {
  const d = Math.abs(a - b) % Math.PI;
  return Math.min(d, Math.PI - d);
};

function meanAxis(a: number, b: number): number {
  const mean =
    Math.atan2(
      Math.sin(2 * a) + Math.sin(2 * b),
      Math.cos(2 * a) + Math.cos(2 * b),
    ) / 2;
  return mean < 0 ? mean + Math.PI : mean;
}

/** Distance between two nearly parallel lines, measured along their mean normal. */
function separation(a: Line, b: Line): number {
  const same = Math.abs(a.theta - b.theta) < Math.PI / 2;
  return same ? Math.abs(a.rho - b.rho) : Math.abs(a.rho + b.rho);
}

function intersect(a: Line, b: Line): Point | undefined {
  const det = Math.sin(b.theta - a.theta);
  if (Math.abs(det) < 1e-6) return undefined;
  const ca = Math.cos(a.theta);
  const sa = Math.sin(a.theta);
  const cb = Math.cos(b.theta);
  const sb = Math.sin(b.theta);
  return {
    x: (a.rho * sb - b.rho * sa) / det,
    y: (b.rho * ca - a.rho * cb) / det,
  };
}

function orientation(q: readonly Point[]): number {
  let s = 0;
  for (let i = 0; i < q.length; i++) {
    const a = q[i]!;
    const b = q[(i + 1) % q.length]!;
    s += a.x * b.y - b.x * a.y;
  }
  return s;
}

export const polygonArea = (q: readonly Point[]) =>
  Math.abs(orientation(q)) / 2;

function isConvex(q: readonly Point[]): boolean {
  const signs = q.map((p, i) => {
    const b = q[(i + 1) % 4]!;
    const c = q[(i + 2) % 4]!;
    return (b.x - p.x) * (c.y - b.y) - (b.y - p.y) * (c.x - b.x);
  });
  return signs.every((s) => s > 0) || signs.every((s) => s < 0);
}

interface Pair {
  readonly a: Line;
  readonly b: Line;
  readonly axis: number;
}

function parallelPairs(lines: readonly Line[], minSep: number): Pair[] {
  const pairs: Pair[] = [];
  for (let i = 0; i < lines.length; i++) {
    for (let j = i + 1; j < lines.length; j++) {
      const a = lines[i]!;
      const b = lines[j]!;
      if (axisGap(a.theta, b.theta) > MAX_PARALLEL_SKEW) continue;
      if (separation(a, b) < minSep) continue;
      pairs.push({ a, b, axis: meanAxis(a.theta, b.theta) });
    }
  }
  return pairs;
}

export interface Candidate {
  /** Clockwise in screen space, starting anywhere. */
  readonly corners: Quad;
  readonly votes: number;
}

function cornersOf(p: Pair, q: Pair): Quad | undefined {
  const pts = [
    intersect(p.a, q.a),
    intersect(p.a, q.b),
    intersect(p.b, q.b),
    intersect(p.b, q.a),
  ];
  if (pts.some((x) => !x)) return undefined;
  const corners = pts as Point[];
  const ordered = orientation(corners) > 0 ? corners : corners.reverse();
  return ordered as unknown as Quad;
}

const inside = (q: Quad, w: number, h: number) =>
  q.every(
    (p) =>
      p.x > -SLACK * w &&
      p.x < (1 + SLACK) * w &&
      p.y > -SLACK * h &&
      p.y < (1 + SLACK) * h,
  );

/** Convex quadrilaterals formed by two pairs of near-parallel lines, sized and shaped like a card. */
export function quadCandidates(
  lines: readonly Line[],
  w: number,
  h: number,
  aspectRange: readonly [number, number],
  areaRange: readonly [number, number],
): Candidate[] {
  const pairs = parallelPairs(lines, MIN_SEPARATION * Math.min(w, h));
  const out: Candidate[] = [];
  for (let i = 0; i < pairs.length; i++) {
    for (let j = i + 1; j < pairs.length; j++) {
      const p = pairs[i]!;
      const q = pairs[j]!;
      if (axisGap(p.axis, q.axis) < MIN_RIGHT_ANGLE) continue;
      if (p.a === q.a || p.a === q.b || p.b === q.a || p.b === q.b) continue;
      const corners = cornersOf(p, q);
      if (!corners || !isConvex(corners) || !inside(corners, w, h)) continue;
      const share = polygonArea(corners) / (w * h);
      if (share < areaRange[0] || share > areaRange[1]) continue;
      const ratio = rectifiedRatio(corners, w, h);
      if (ratio < aspectRange[0] || ratio > aspectRange[1]) continue;
      out.push({
        corners,
        votes: p.a.votes + p.b.votes + q.a.votes + q.b.votes,
      });
    }
  }
  return out;
}
