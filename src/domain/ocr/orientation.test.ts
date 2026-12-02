import { describe, expect, it } from 'vitest';
import type { OcrWord } from './match';
import {
  turnsToTry,
  chooseTurns,
  scoreReading,
  type Reading,
} from './orientation';

const reading = (turns: number, over: Partial<Reading> = {}): Reading => ({
  turns,
  model: false,
  mrz: false,
  confidence: 0,
  ...over,
});
const word = (text: string, confidence = 90): OcrWord => ({
  text,
  confidence,
  bbox: { x: 0.1, y: 0.1, w: 0.1, h: 0.03 },
});

describe('chooseTurns', () => {
  it.each<[string, Reading[], number]>([
    [
      'turns upside down when only that pass identified a model',
      [
        reading(0, { confidence: 90 }),
        reading(2, { model: true, confidence: 70 }),
      ],
      2,
    ],
    [
      'a tie keeps the first tried',
      [
        reading(0, { model: true, confidence: 70 }),
        reading(2, { model: true, confidence: 70 }),
      ],
      0,
    ],
    [
      'exactly the margin is enough',
      [reading(0, { confidence: 50 }), reading(2, { confidence: 65 })],
      2,
    ],
    [
      'the upright reading is the one with turns 0, wherever it is listed',
      [
        reading(2, { confidence: 10 }),
        reading(0, { confidence: 60 }),
        reading(1, { confidence: 70 }),
      ],
      0,
    ],
    ['no readings stays as it is', [], 0],
  ])('%s', (_name, readings, expected) => {
    expect(chooseTurns(readings)).toBe(expected);
  });
});

describe('scoreReading', () => {
  it('sees a model in the words of either side, and none in other words', () => {
    for (const [texts, model] of [
      [['REINO', 'DE', 'ESPAÑA'], true],
      [['LUGAR', 'DE', 'NACIMIENTO'], true],
      [['XQZ'], false],
    ] as const) {
      const r = scoreReading(
        2,
        texts.map((t) => word(t)),
      );
      expect([r.turns, r.model, r.mrz], texts.join(' ')).toEqual([
        2,
        model,
        false,
      ]);
    }
  });

  it('sees an MRZ line, not a long street', () => {
    const mrz = scoreReading(0, [word('IDESPCAA0000049999999R<<<<<<')]);
    expect(mrz.mrz).toBe(true);
    const street = scoreReading(0, [word('CBARRANCODELNOVILLO26P02F')]);
    expect(street.mrz).toBe(false);
  });

  it('averages the confidence of text words only', () => {
    const r = scoreReading(0, [
      word('MADRID', 80),
      word('JUAN', 60),
      word('ESP', 100),
      word('x', 5),
      word('-', 0),
    ]);
    expect(r.confidence).toBe(80);
  });

  it('scores nothing as zero', () => {
    expect(scoreReading(0, [])).toEqual(reading(0));
  });
});

describe('turnsToTry', () => {
  it.each([
    [1200, 1000, [0, 2]],
    [1000, 950, [0, 2, 1, 3]],
  ])('first side %i, next side %i: %j', (first, second, expected) => {
    expect(turnsToTry(first, second)).toEqual(expected);
  });
});
