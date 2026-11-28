import { describe, expect, it } from 'vitest';
import { decideVerdict, type Verdict } from './verdict';

describe('decideVerdict', () => {
  it.each<[string, { sigValid: boolean; mismatches: number }, Verdict]>([
    ['bad signature', { sigValid: false, mismatches: 0 }, 'invalid-signature'],
    [
      'bad signature wins over mismatches',
      { sigValid: false, mismatches: 9 },
      'invalid-signature',
    ],
    ['valid and unchanged', { sigValid: true, mismatches: 0 }, 'intact-yours'],
    [
      'one mismatching cell is tolerated',
      { sigValid: true, mismatches: 1 },
      'intact-yours',
    ],
    [
      'two mismatching cells',
      { sigValid: true, mismatches: 2 },
      'yours-altered',
    ],
    [
      'many mismatching cells',
      { sigValid: true, mismatches: 40 },
      'yours-altered',
    ],
  ])('%s', (_name, input, expected) => {
    expect(decideVerdict(input)).toBe(expected);
  });
});
