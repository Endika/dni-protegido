import type { CheckResult } from '../../application/check-copy';
import { formatCode } from '../../domain/copy-code/code';
import type { Verdict } from '../../domain/seal/verdict';
import { formatDate } from '../../domain/watermark/layout';
import { fromIsoDate } from '../flow';
import type { MessageKey } from '../i18n';
import type { Say } from './summary';

export type Tone = 'ok' | 'alert' | 'neutral';

export interface VerdictView {
  tone: Tone;
  title: string;
  body: string;
  /** The copy code the check found, when it proves anything about it. */
  code: string | undefined;
  /** What the registry says about that code, or why it says nothing. */
  lines: readonly string[];
}

const COPY: Record<
  Verdict,
  { tone: Tone; title: MessageKey; body: MessageKey }
> = {
  'intact-yours': {
    tone: 'ok',
    title: 'verdict.intact.title',
    body: 'verdict.intact.body',
  },
  'yours-altered': {
    tone: 'alert',
    title: 'verdict.altered.title',
    body: 'verdict.altered.body',
  },
  'invalid-signature': {
    tone: 'neutral',
    title: 'verdict.invalid.title',
    body: 'verdict.invalid.body',
  },
  'no-seal': {
    tone: 'neutral',
    title: 'verdict.noseal.title',
    body: 'verdict.noseal.body',
  },
};

const shownDate = (iso: string) => {
  const d = fromIsoDate(iso);
  return d ? formatDate(d) : iso;
};

/** Says only what the verdict proves: a forged seal vouches for no code. */
export function describeCheck(result: CheckResult, say: Say): VerdictView {
  const copy = COPY[result.verdict];
  const vouched =
    result.verdict !== 'invalid-signature' && result.code !== null;
  const lines: string[] = [];
  if (vouched && result.verdict === 'no-seal')
    lines.push(say('verdict.hidden'));
  if (vouched && result.entry) {
    lines.push(
      say('verdict.recipient', {
        recipient: result.entry.recipient,
        purpose: result.entry.purpose,
        date: shownDate(result.entry.date),
      }),
    );
  } else if (vouched) {
    lines.push(say('verdict.unknown'));
  }
  return {
    tone: copy.tone,
    title: say(copy.title),
    body: say(copy.body),
    code: vouched ? formatCode(result.code as number) : undefined,
    lines,
  };
}
