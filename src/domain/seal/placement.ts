export type SealCorner = 'tl' | 'tr' | 'bl' | 'br';
/** Which card region of the exported image the seal belongs to. */
export type SealPart = 'single' | 'top' | 'bottom';

/** Where the seal's QR sits and which region it stamps. */
export interface SealPlacement {
  readonly corner: SealCorner;
  readonly part: SealPart;
}

export const DEFAULT_PLACEMENT: SealPlacement = {
  corner: 'br',
  part: 'single',
};

export const isDefaultPlacement = (p: SealPlacement) =>
  p.corner === DEFAULT_PLACEMENT.corner && p.part === DEFAULT_PLACEMENT.part;
