import type { Box, Rect, ZoneId } from '../masking/boxes';
import type { Model, Side } from '../masking/templates';
import {
  grow,
  isMrzText,
  overlaps,
  toLines,
  union,
  type Line,
  type OcrWord,
} from './match';

export interface Anchored {
  readonly zone: ZoneId;
  readonly rect: Rect;
}

const MARGIN = 0.008;
const SEGMENT_GAP = 0.06;
const MIN_HEIGHT = 0.012;
const MAX_HEIGHT = 0.07;
const MIN_LETTERS = 3;
const MIN_DIGITS = 2;
const MIN_CONFIDENCE = 60;
const MRZ_CLEARANCE = 0.015;
const DEFAULT_MRZ_TOP = 0.64;
const COLUMN_LEFT = 0.05;
const COLUMN_RIGHT = 0.08;
const VALUE_REACH = 0.09;
const PARENTS_REACH = 0.1;
const BIRTH_REACH = 0.14;
const COVERED = 0.6;
const DNI_NUMBER = /^\d{8}[A-Z]$/;

/** Printed values that must stay readable, measured on the PRADO specimens. */
const EQUIPO_AREA: Partial<Record<Model, Rect>> = {
  dni3: { x: 0.015, y: 0.36, w: 0.09, h: 0.25 },
  dnie2: { x: 0.64, y: 0.47, w: 0.3, h: 0.12 },
};

const FRONT_LABELS: readonly (readonly [string, ZoneId, Model | undefined])[] =
  [
    ['NUM SOPORTE', 'idesp', undefined],
    ['SOPORTE', 'idesp', undefined],
    ['IDESP', 'idesp', 'dnie2'],
    ['VALIDEZ', 'expiryDate', undefined],
    ['VALIDO HASTA', 'expiryDate', undefined],
    ['NACIMIENTO', 'birthDate', 'dni4'],
    ['FECHA DE NACIMIENTO', 'birthDate', undefined],
    ['EMISION', 'issueDate', 'dni4'],
    ['FECHA DE EXPEDICION', 'issueDate', undefined],
  ];

const normalise = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toUpperCase()
    .replace(/[^A-Z0-9 /<]/g, '');

function distance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let diagonal = row[0]!;
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const above = row[j]!;
      row[j] = Math.min(
        above + 1,
        row[j - 1]! + 1,
        diagonal + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      diagonal = above;
    }
  }
  return row[b.length]!;
}

/** Read within one edit per five letters of the printed label. */
const reads = (text: string, label: string): boolean =>
  distance(normalise(text), label.replace(/ /g, '')) <=
  Math.floor(label.replace(/ /g, '').length / 5);

interface Segment {
  readonly text: string;
  readonly rect: Rect;
  readonly words: readonly OcrWord[];
}

/** The runs of words that are close together; a far-away word starts another. */
function runsOf(words: readonly OcrWord[]): OcrWord[][] {
  const runs: OcrWord[][] = [];
  for (const word of words) {
    const run = runs.at(-1);
    const end = run?.at(-1);
    if (run && word.bbox.x - (end!.bbox.x + end!.bbox.w) <= SEGMENT_GAP) {
      run.push(word);
    } else runs.push([word]);
  }
  return runs;
}

/** The runs of a line whose words are close together. */
function segmentsOf(line: Line): Segment[] {
  return runsOf(line.words).map((run) => ({
    text: run.map((w) => normalise(w.text)).join(''),
    rect: union(run.map((w) => w.bbox)),
    words: run,
  }));
}

const printed = (w: OcrWord): boolean =>
  (w.confidence ?? 100) >= MIN_CONFIDENCE &&
  w.bbox.h >= MIN_HEIGHT &&
  w.bbox.h <= MAX_HEIGHT &&
  w.bbox.h < 2 * w.bbox.w;

const readable = (w: OcrWord): string =>
  normalise(w.text).replace(/[^A-Z0-9/]/g, '');

/** Words that look like printed text of the card, not scan noise or rotated codes. */
const usable = (w: OcrWord): boolean => {
  const text = readable(w);
  return (
    printed(w) && text.length >= (/^\d+$/.test(text) ? MIN_DIGITS : MIN_LETTERS)
  );
};

/** Any word that could be part of a printed line, however short (`C/`, `D`, `20`). */
const plausible = (w: OcrWord): boolean =>
  printed(w) && readable(w).length >= 1;

/** A whole line of the MRZ: a street such as `C/ ...` with one stray `<` is not. */
const isMrzLine = (text: string): boolean =>
  !/[ /]/.test(text) && isMrzText(text);

function mrzTop(lines: readonly Line[]): number {
  const tops = lines
    .filter((l) => isMrzLine(l.words.map((w) => normalise(w.text)).join('')))
    .map((l) => l.bbox.y);
  return tops.length ? Math.min(...tops) : DEFAULT_MRZ_TOP;
}

const sameColumn = (label: Rect, value: Rect): boolean =>
  value.x >= label.x - COLUMN_LEFT && value.x <= label.x + COLUMN_RIGHT;

/** Words of `line` from `from` on, as long as each is close to the one before. */
const run = (line: Line, from: number, until: number): OcrWord[] =>
  runsOf(line.words.filter((w) => w.bbox.x >= from && w.bbox.x < until))[0] ??
  [];

const onRowRightOf = (o: Rect, label: Rect): boolean =>
  o.x > label.x && Math.abs(o.y - label.y) < label.h;

const startsBelow = (l: Line, label: Rect): boolean =>
  l.bbox.y > label.y + label.h * 0.4 &&
  l.bbox.y - (label.y + label.h) <= VALUE_REACH;

/** Front: the line printed under a label gives the value it names, up to the next label's column. */
function frontValues(model: Model, lines: readonly Line[]): Anchored[] {
  const labels = lines.flatMap((line) =>
    segmentsOf(line).flatMap((segment) => {
      const hit = FRONT_LABELS.find(
        ([name, , only]) =>
          (!only || only === model) && reads(segment.text, name),
      );
      return hit ? [{ zone: hit[1], rect: segment.rect }] : [];
    }),
  );
  return labels.flatMap((label) => {
    const next = Math.min(
      1,
      ...labels
        .filter((o) => onRowRightOf(o.rect, label.rect))
        .map((o) => o.rect.x - 0.01),
    );
    const below = lines
      .filter((l) => startsBelow(l, label.rect))
      .map((l) => run(l, label.rect.x - COLUMN_LEFT, next))
      .find((words) => words.length > 0);
    const text = below?.map((w) => normalise(w.text)).join('');
    return below && !DNI_NUMBER.test(text!)
      ? [
          {
            zone: label.zone,
            rect: grow(union(below.map((w) => w.bbox)), MARGIN),
          },
        ]
      : [];
  });
}

const under = (label: Segment, s: Segment, reach: number): boolean =>
  s.rect.y > label.rect.y &&
  s.rect.y - label.rect.y <= reach &&
  sameColumn(label.rect, s.rect);

function zoneOf(
  s: Segment,
  parents: readonly Segment[],
  birth: readonly Segment[],
): ZoneId {
  if (parents.some((p) => under(p, s, PARENTS_REACH))) return 'parents';
  if (birth.some((b) => under(b, s, BIRTH_REACH))) return 'birthplace';
  return 'address';
}

/** Back: every printed line above the MRZ, except the equipment code, with the lines under «HIJO/A DE» as parents. */
function backValues(model: Model, lines: readonly Line[]): Anchored[] {
  const limit = mrzTop(lines) - MRZ_CLEARANCE;
  const equipo = EQUIPO_AREA[model];
  const segments = lines.flatMap(segmentsOf);
  const parents = segments.filter(
    (s) => reads(s.text, 'HIJOA DE') || reads(s.text, 'HIJOA'),
  );
  const birth = segments.filter((s) => reads(s.text, 'LUGAR DE NACIMIENTO'));
  return segments
    .filter(
      (s) =>
        /[A-Z]/.test(s.text) &&
        s.words.some(usable) &&
        s.rect.y + s.rect.h <= limit &&
        !(equipo && overlaps(s.rect, equipo)),
    )
    .map((s) => ({
      zone: zoneOf(s, parents, birth),
      rect: grow(s.rect, MARGIN),
    }));
}

/**
 * Value lines the template may have missed, found by what the card prints:
 * on the front, the line under VALIDEZ, VÁLIDO HASTA, NUM SOPORT, IDESP or
 * EMISIÓN; on the back, every readable line above the MRZ. Names, surnames,
 * the DNI number and the equipment code are never returned.
 */
export function anchoredZones(
  side: Side,
  model: Model,
  words: readonly OcrWord[],
): Anchored[] {
  return side === 'front'
    ? frontValues(model, toLines(words.filter(usable)))
    : backValues(model, toLines(words.filter(plausible)));
}

const coveredShare = (rect: Rect, boxes: readonly Box[]): number => {
  const area = rect.w * rect.h;
  return Math.max(
    0,
    ...boxes
      .filter((b) => b.on)
      .map((b) => {
        const w =
          Math.min(rect.x + rect.w, b.rect.x + b.rect.w) -
          Math.max(rect.x, b.rect.x);
        const h =
          Math.min(rect.y + rect.h, b.rect.y + b.rect.h) -
          Math.max(rect.y, b.rect.y);
        return (Math.max(0, w) * Math.max(0, h)) / area;
      }),
  );
};

/** Adds a box for each anchored value the boxes do not already cover (an optional zone's box follows its template box's switch); nothing is ever removed or shrunk. */
export function addAnchored(
  boxes: readonly Box[],
  found: readonly Anchored[],
): readonly Box[] {
  const out = [...boxes];
  for (const a of found) {
    const optional = a.zone === 'birthDate';
    const seen = optional
      ? out.map((b) => (b.zone === a.zone ? { ...b, on: true } : b))
      : out;
    if (coveredShare(a.rect, seen) >= COVERED) continue;
    const n = out.filter((b) => b.id.includes('-ocr')).length + 1;
    const on = optional
      ? (out.find((b) => b.zone === a.zone)?.on ?? false)
      : true;
    out.push({ id: `${a.zone}-ocr${n}`, zone: a.zone, rect: a.rect, on });
  }
  return out.length === boxes.length ? boxes : out;
}
