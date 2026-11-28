import { CARD_W } from '../geometry/homography';

export const PREVIEW_W = 856;

/** Preview height for a card `h` rows high at working width. */
export const previewHeight = (cardH: number) =>
  Math.round((PREVIEW_W * cardH) / CARD_W);
