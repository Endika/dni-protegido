import type { Point, Quad } from '../quad';

type Vec3 = readonly [number, number, number];

/** Plausible focal lengths, in long sides of the image; a wild estimate means noise, not a camera. */
const MIN_FOCAL = 0.5;
const MAX_FOCAL = 2;
/**
 * A phone's main camera (about 26 mm equivalent), assumed when the shape cannot
 * tell the focal length: a card pitched straight towards the camera.
 */
const PHONE_FOCAL = 0.8;

export { ID1_ASPECT } from '../document';

const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const scaled = (k: number, a: Vec3, b: Vec3): Vec3 => [
  k * a[0] - b[0],
  k * a[1] - b[1],
  k * a[2] - b[2],
];
const homog = (p: Point): Vec3 => [p.x, p.y, 1];
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

function naiveAspect(q: Quad): number {
  const w = (dist(q[0], q[1]) + dist(q[3], q[2])) / 2;
  const h = (dist(q[0], q[3]) + dist(q[1], q[2])) / 2;
  return w / h;
}

/** Focal length (pixels) implied by the quad being a rectangle, or undefined when it is degenerate. */
function focalLength(n2: Vec3, n3: Vec3, u0: number, v0: number) {
  const denom = n2[2] * n3[2];
  if (Math.abs(denom) < 1e-9) return undefined;
  const f2 =
    -(
      n2[0] * n3[0] -
      (n2[0] * n3[2] + n2[2] * n3[0]) * u0 +
      denom * u0 * u0 +
      (n2[1] * n3[1] - (n2[1] * n3[2] + n2[2] * n3[1]) * v0 + denom * v0 * v0)
    ) / denom;
  return f2 > 0 ? Math.sqrt(f2) : undefined;
}

const lengthSq = (n: Vec3, u0: number, v0: number, f: number) =>
  ((n[0] - u0 * n[2]) / f) ** 2 + ((n[1] - v0 * n[2]) / f) ** 2 + n[2] ** 2;

/**
 * Width over height of the rectangle that `q` (clockwise, first edge = width)
 * is a perspective view of, with the principal point at the image centre
 * (Zhang and He, "Whiteboard scanning", 2007). Falls back to side lengths.
 */
export function rectifiedAspect(q: Quad, imgW: number, imgH: number): number {
  const [m1, m2, m4, m3] = q.map(homog) as [Vec3, Vec3, Vec3, Vec3];
  const k2 = dot(cross(m1, m4), m3) / dot(cross(m2, m4), m3);
  const k3 = dot(cross(m1, m4), m2) / dot(cross(m3, m4), m2);
  const n2 = scaled(k2, m2, m1);
  const n3 = scaled(k3, m3, m1);
  if (!Number.isFinite(k2 + k3)) return naiveAspect(q);
  const u0 = imgW / 2;
  const v0 = imgH / 2;
  const long = Math.max(imgW, imgH);
  const ratioAt = (f: number) =>
    Math.sqrt(lengthSq(n2, u0, v0, f) / lengthSq(n3, u0, v0, f));
  const measured = focalLength(n2, n3, u0, v0);
  const f =
    measured === undefined
      ? PHONE_FOCAL * long
      : Math.min(MAX_FOCAL * long, Math.max(MIN_FOCAL * long, measured));
  const ratio = ratioAt(f);
  return Number.isFinite(ratio) && ratio > 0 ? ratio : naiveAspect(q);
}

/** Long over short side of the rectangle that `q` views, whichever way it is turned. */
export function rectifiedRatio(q: Quad, imgW: number, imgH: number): number {
  const wide = rectifiedAspect(q, imgW, imgH);
  return Math.max(wide, 1 / wide);
}
