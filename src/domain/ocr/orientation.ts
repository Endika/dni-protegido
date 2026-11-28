import type { Side } from '../masking/templates';
import { isMrzText, type OcrWord } from './match';
import { detectModel } from './model';

/** Quarter turns tried, in order: as it is, upside down, then the two sideways ones. */
export const TURNS_TO_TRY = [0, 2, 1, 3] as const;
/** Corners whose first side is this much longer than the next already hold the card the long way. */
const LANDSCAPE = 1.2;

/**
 * The turns worth reading for corners whose first side is `first` long and the
 * next one `second`. A card is wider than tall, so when the corners already
 * hold it that way, a quarter turn would only squash it sideways.
 */
export function turnsToTry(first: number, second: number): readonly number[] {
  return first >= LANDSCAPE * second ? [0, 2] : TURNS_TO_TRY;
}

export interface Reading {
  readonly turns: number;
  /** A DNI model the text identified. */
  readonly model: boolean;
  /** A line of the MRZ was read, which only happens when the card is upright. */
  readonly mrz: boolean;
  /** Mean engine confidence over the words that look like text, 0..100. */
  readonly confidence: number;
}

/** A turned reading must beat the card as it is by this much to be believed. */
const TURN_MARGIN = 15;
const SIDES: readonly Side[] = ['front', 'back'];
const MIN_LETTERS = 3;

const letters = (text: string) => text.replace(/[^A-Za-z0-9<]/g, '');

/** What one OCR pass says about how upright the card was. */
export function scoreReading(
  turns: number,
  words: readonly OcrWord[],
): Reading {
  const texty = words.filter((w) => letters(w.text).length >= MIN_LETTERS);
  const mean = texty.length
    ? texty.reduce((s, w) => s + (w.confidence ?? 100), 0) / texty.length
    : 0;
  return {
    turns,
    model: SIDES.some((side) => detectModel(side, words) !== undefined),
    mrz: words.some((w) => isMrzText(w.text)),
    confidence: mean,
  };
}

/** Enough to stop trying other turns. */
export const isUpright = (r: Reading): boolean => r.model || r.mrz;

/**
 * The turn to keep: the first reading that identified a model or an MRZ
 * (the best of them by confidence), else the most confident text, else none.
 */
export function chooseTurns(readings: readonly Reading[]): number {
  const best = (list: readonly Reading[]) =>
    list.reduce<Reading | undefined>(
      (top, r) => (!top || r.confidence > top.confidence ? r : top),
      undefined,
    );
  const sure = best(readings.filter(isUpright));
  if (sure) return sure.turns;
  const guess = best(readings);
  const upright = readings.find((r) => r.turns === 0)?.confidence ?? 0;
  return guess && guess.confidence >= upright + TURN_MARGIN ? guess.turns : 0;
}
