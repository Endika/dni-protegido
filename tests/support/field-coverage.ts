import { solveHomography } from '../../src/domain/geometry/homography';
import type { Point, Quad } from '../../src/domain/geometry/quad';
import { templateFor } from '../../src/domain/masking/templates';
import { PASSPORT_COVER } from './passport';

const unit: Quad = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
];

const through = (m: Float64Array, p: Point): Point => {
  const d = m[6]! * p.x + m[7]! * p.y + m[8]!;
  return {
    x: (m[0]! * p.x + m[1]! * p.y + m[2]!) / d,
    y: (m[3]! * p.x + m[4]! * p.y + m[5]!) / d,
  };
};

/** `found` started at the corner nearest to the first corner of `truth`, so both name the same page corners. */
function alignedTo(found: Quad, truth: Quad): Quad {
  const gap = (k: number) =>
    truth.reduce(
      (s, p, i) =>
        s +
        Math.hypot(p.x - found[(i + k) % 4]!.x, p.y - found[(i + k) % 4]!.y),
      0,
    );
  const best = [0, 1, 2, 3].reduce((a, b) => (gap(b) < gap(a) ? b : a));
  return [0, 1, 2, 3].map((i) => found[(i + best) % 4]!) as unknown as Quad;
}

/**
 * The default fields (the ink extents measured on the specimen) that the template boxes alone
 * leave uncovered when the page was framed by `found` instead of by its `truth` corners.
 * Each field is sampled on a grid and every sample must lie inside a box that is on.
 */
export function uncoveredFields(found: Quad, truth: Quad): string[] {
  const photoOfPage = solveHomography(unit, truth);
  const pageOfPhoto = solveHomography(alignedTo(found, truth), unit);
  const boxes = templateFor('passport', 'front').filter((b) => b.on);
  const bad: string[] = [];
  for (const [name, [x0, y0, x1, y1]] of Object.entries(PASSPORT_COVER)) {
    let outside = 0;
    for (let i = 0; i <= 8; i++)
      for (let j = 0; j <= 3; j++) {
        const own = {
          x: x0 + ((x1 - x0) * i) / 8,
          y: y0 + ((y1 - y0) * j) / 3,
        };
        const p = through(pageOfPhoto, through(photoOfPage, own));
        const inBox = boxes.some(
          (b) =>
            p.x >= b.rect.x &&
            p.x <= b.rect.x + b.rect.w &&
            p.y >= b.rect.y &&
            p.y <= b.rect.y + b.rect.h,
        );
        if (!inBox) outside++;
      }
    if (outside > 0)
      bad.push(`${name}: ${outside} of 36 samples outside the boxes`);
  }
  return bad;
}
