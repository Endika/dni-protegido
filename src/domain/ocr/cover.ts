import type { Box } from '../masking/boxes';
import type { Model, Side } from '../masking/templates';
import { addAnchored, anchoredZones } from './anchor';
import { adjustBoxes, type OcrWord } from './match';

/** What a reading adds to a side's boxes: the grown template boxes plus the values found by label. */
export function coverReading(
  boxes: readonly Box[],
  side: Side,
  model: Model,
  words: readonly OcrWord[],
): readonly Box[] {
  if (model === 'passport') return adjustBoxes(boxes, words, true);
  return addAnchored(
    adjustBoxes(boxes, words),
    anchoredZones(side, model, words),
  );
}
