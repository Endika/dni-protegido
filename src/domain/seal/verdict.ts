export type Verdict =
  'intact-yours' | 'yours-altered' | 'invalid-signature' | 'no-seal';

export const ALTERED_AT_CELLS = 2;

export function decideVerdict(i: {
  sigValid: boolean;
  mismatches: number;
}): Verdict {
  if (!i.sigValid) return 'invalid-signature';
  return i.mismatches >= ALTERED_AT_CELLS ? 'yours-altered' : 'intact-yours';
}
