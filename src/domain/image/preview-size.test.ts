import { expect, it } from 'vitest';
import { previewHeight } from './preview-size';

it('scales a card height by the preview width over the card width', () => {
  expect(previewHeight(1080)).toBe(540);
  expect(previewHeight(1081)).toBe(541);
});
