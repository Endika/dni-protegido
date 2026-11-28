export type DocKind = 'dni' | 'passport';

/** ICAO TD3 data page, 125 × 88 mm. */
export const PASSPORT_ASPECT = 125 / 88;
/** ID-1 long side over short side. */
export const ID1_ASPECT = 85.6 / 53.98;

export const aspectOf = (kind?: DocKind): number =>
  kind === 'passport' ? PASSPORT_ASPECT : ID1_ASPECT;

/** The shape a page of `kind` has and how far a photographed one may stray from it. */
export interface Shape {
  readonly aspect: number;
  readonly tolerance: number;
  /** Also read the edges at the ordinary contrast, which sees the seam against another page of a booklet. */
  readonly bookletSeam: boolean;
}

/** A passport is tighter: the data page is close to many sheets (A4 is 1.414), so a loose fit would take them all. */
export const shapeOf = (kind: DocKind): Shape => ({
  aspect: aspectOf(kind),
  tolerance: kind === 'passport' ? 0.08 : 0.12,
  bookletSeam: kind === 'passport',
});
