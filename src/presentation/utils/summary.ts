import {
  sharedSides,
  type ImagePart,
  type ShareChoice,
} from '../../application/protect-copy';
import type { DocKind } from '../../domain/geometry/document';
import { formatDate } from '../../domain/watermark/layout';
import type { Box } from '../../domain/masking/boxes';
import type { MessageKey } from '../i18n';
import { coveredZones, type ZoneKey } from './zones';

export type Say = (key: MessageKey, vars?: Record<string, string>) => string;

export interface SummaryInput {
  purpose: string;
  recipient: string;
  date: Date;
  boxes: { front: readonly Box[]; back: readonly Box[] };
  share: ShareChoice;
  /** A passport is one image of its data page; the DNI is told by its sides. */
  kind: DocKind;
}

export type SummaryRowId =
  'purpose' | 'recipient' | 'date' | 'covered' | 'share';

export interface SummaryRow {
  readonly id: SummaryRowId;
  readonly value: string;
}

const ZONE_LABEL: Record<Exclude<ZoneKey, 'custom'>, MessageKey> = {
  dates: 'zone.dates',
  can: 'zone.can',
  signature: 'zone.signature',
  birthDate: 'zone.birthDate',
  photo: 'zone.photo',
  idesp: 'zone.idesp',
  personalNumber: 'zone.personalNumber',
  authority: 'zone.authority',
  mrz: 'zone.mrz',
  parents: 'zone.parents',
  birthplace: 'zone.birthplace',
  address: 'zone.address',
};

const SIDES_LABEL = {
  front: 'share.front',
  back: 'share.back',
  both: 'share.both',
} as const;

export function shareLabel(share: ShareChoice, say: Say): string {
  const sides = say(SIDES_LABEL[share.sides]);
  if (share.sides !== 'both') return sides;
  return `${sides} · ${say(share.combined ? 'share.combined' : 'share.separate')}`;
}

export function sharedBoxes(i: Pick<SummaryInput, 'boxes' | 'share'>) {
  return sharedSides(i.share).flatMap((side) => i.boxes[side]);
}

export function summaryRows(i: SummaryInput, say: Say): readonly SummaryRow[] {
  const zones = coveredZones(sharedBoxes(i)).map((key) =>
    say(key === 'custom' ? 'zone.added' : ZONE_LABEL[key]),
  );
  return [
    { id: 'purpose', value: i.purpose.trim() },
    { id: 'recipient', value: i.recipient.trim() },
    { id: 'date', value: formatDate(i.date) },
    {
      id: 'covered',
      value: zones.length ? zones.join(', ') : say('summary.nothing'),
    },
    {
      id: 'share',
      value:
        i.kind === 'passport'
          ? say('summary.passport.page')
          : shareLabel(i.share, say),
    },
  ];
}

const PART_SUFFIX = {
  front: '-anverso',
  back: '-reverso',
  both: '',
} as const;

/** File names for the images protectCopy returns, one per part. */
export function exportNames(
  code: string,
  parts: readonly ImagePart[],
  kind?: DocKind,
): readonly string[] {
  const base = `dni-protegido-${code}`;
  if (kind === 'passport') return [`${base}.jpg`];
  return parts.map((part) => `${base}${PART_SUFFIX[part]}.jpg`);
}

/** The seal was asked for and the copy went out without it. */
export const sealMissing = (r: { sealRequested: boolean; sealed: boolean }) =>
  r.sealRequested && !r.sealed;
