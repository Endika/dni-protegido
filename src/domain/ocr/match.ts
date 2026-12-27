import type { Raster } from '../image/pixels';
import type { Box, Rect } from '../masking/boxes';

export interface OcrWord {
  readonly text: string;
  readonly bbox: Rect;
  /** 0..100 as the engine reports it; absent when unknown. */
  readonly confidence?: number;
}

export interface OcrEngine {
  recognize(r: Raster): Promise<readonly OcrWord[]>;
}

export interface Line {
  readonly words: readonly OcrWord[];
  readonly bbox: Rect;
}

const MARGIN = 0.02;
const MRZ_MIN_LENGTH = 25;
const MRZ_LINE = new RegExp(`^[A-Z0-9<]{${MRZ_MIN_LENGTH},}$`);
const MRZ_MIN_FILLER = 0.2;
const DATE = /^\d{2} \d{2} \d{4}$/;
const SIX_DIGITS = /^\d{6}$/;
const MAX_DATE_DISTANCE = 0.08;
const CAN_MIN = { x: 0.65, y: 0.75 };
const GHOST_BAND = { min: 0.6, max: 0.75 };

/** Whether the text, ignoring case and anything but letters, digits and fillers, is a line of an MRZ. */
export const isMrzText = (text: string): boolean => {
  const kept = text.toUpperCase().replace(/[^A-Z0-9<]/g, '');
  return kept.length >= MRZ_MIN_LENGTH && kept.includes('<');
};

export const union = (rects: readonly Rect[]): Rect => {
  const x0 = Math.min(...rects.map((r) => r.x));
  const y0 = Math.min(...rects.map((r) => r.y));
  const x1 = Math.max(...rects.map((r) => r.x + r.w));
  const y1 = Math.max(...rects.map((r) => r.y + r.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
};

/** The rect pushed out by `m` on every side, kept inside the card. */
export const grow = (r: Rect, m: number): Rect => {
  const x0 = Math.max(0, r.x - m);
  const y0 = Math.max(0, r.y - m);
  const x1 = Math.min(1, r.x + r.w + m);
  const y1 = Math.min(1, r.y + r.h + m);
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
};

const centre = (r: Rect): { x: number; y: number } => ({
  x: r.x + r.w / 2,
  y: r.y + r.h / 2,
});

const verticalOverlap = (a: Rect, b: Rect): number =>
  Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);

export const toLines = (words: readonly OcrWord[]): Line[] => {
  const groups: OcrWord[][] = [];
  const sorted = [...words].sort((a, b) => a.bbox.y - b.bbox.y);
  for (const word of sorted) {
    const group = groups.find((g) => {
      const box = union(g.map((x) => x.bbox));
      return (
        verticalOverlap(box, word.bbox) > 0.5 * Math.min(box.h, word.bbox.h)
      );
    });
    if (group) group.push(word);
    else groups.push([word]);
  }
  return groups.map((g) => {
    const ordered = [...g].sort((a, b) => a.bbox.x - b.bbox.x);
    return { words: ordered, bbox: union(ordered.map((x) => x.bbox)) };
  });
};

const mrzText = (line: Line): string =>
  line.words
    .map((w) => w.text)
    .join('')
    .replaceAll('«', '<<');

const findMrz = (lines: readonly Line[], template: Rect): Rect | undefined => {
  const hits = lines.filter(
    (l) =>
      overlaps(l.bbox, grow(template, MAX_DATE_DISTANCE)) &&
      MRZ_LINE.test(mrzText(l)),
  );
  const text = hits.map(mrzText).join('');
  const fillers = text.split('<').length - 1;
  if (hits.length === 0 || fillers < text.length * MRZ_MIN_FILLER) {
    return undefined;
  }
  return union(hits.map((l) => l.bbox));
};

const findDates = (lines: readonly Line[]): Rect[] => {
  // Stryker disable next-line ArrayDeclaration: a stray entry has no coordinates, so its distance is NaN and the filter below drops it
  const found: Rect[] = [];
  for (const { words } of lines) {
    // Stryker disable next-line EqualityOperator: at i === words.length nothing is left to read, the loop would only step past the end
    for (let i = 0; i < words.length; ) {
      const size = [1, 2, 3].find((n) =>
        DATE.test(
          words
            .slice(i, i + n)
            .map((w) => w.text)
            .join(' '),
        ),
      );
      if (size === undefined) {
        i++;
        continue;
      }
      found.push(union(words.slice(i, i + size).map((w) => w.bbox)));
      i += size;
    }
  }
  return found;
};

export const overlaps = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

const distance = (a: Rect, b: Rect): number => {
  const p = centre(a);
  const q = centre(b);
  return Math.hypot(p.x - q.x, p.y - q.y);
};

const near = (dist: number): boolean => dist <= MAX_DATE_DISTANCE;

/** Pairs each date box with its nearest unclaimed date, closest pairs first. */
const assignDates = (
  boxes: readonly Box[],
  dates: readonly Rect[],
  printedIssueDate: boolean,
): Map<string, Rect> => {
  const pairs = boxes
    .filter(
      (b) =>
        b.id === 'expiryDate' ||
        b.id === 'birthDate' ||
        (b.id === 'issueDate' && printedIssueDate),
    )
    .flatMap((b) =>
      dates.map((d) => ({ id: b.id, d, dist: distance(b.rect, d) })),
    )
    .filter((p) => near(p.dist))
    .sort((a, b) => a.dist - b.dist);
  const result = new Map<string, Rect>();
  const used = new Set<Rect>();
  for (const { id, d } of pairs) {
    if (result.has(id) || used.has(d)) continue;
    result.set(id, d);
    used.add(d);
  }
  return result;
};

const sixDigitWords = (words: readonly OcrWord[]): OcrWord[] =>
  words.filter(
    (w) => SIX_DIGITS.test(w.text.trim()) && centre(w.bbox).x >= CAN_MIN.x,
  );

const findCan = (words: readonly OcrWord[]): Rect[] =>
  sixDigitWords(words)
    .filter((w) => centre(w.bbox).y >= CAN_MIN.y)
    .map((w) => w.bbox);

const findGhost = (words: readonly OcrWord[]): Rect[] =>
  sixDigitWords(words)
    .filter((w) => {
      const y = centre(w.bbox).y;
      return y >= GHOST_BAND.min && y < GHOST_BAND.max;
    })
    .map((w) => w.bbox);

const nearby = (
  template: Rect,
  candidates: readonly Rect[],
): Rect | undefined =>
  candidates
    .filter((c) => overlaps(c, grow(template, MAX_DATE_DISTANCE)))
    .sort((a, b) => distance(template, a) - distance(template, b))[0];

/** OCR only adds coverage: the template rect always stays inside the result. */
const extend = (template: Rect, found: Rect | undefined): Rect =>
  found ? union([template, grow(found, MARGIN)]) : template;

export function adjustBoxes(
  boxes: readonly Box[],
  words: readonly OcrWord[],
  issueDatePrinted = boxes.some((b) => b.id === 'issueDate-ghost'),
): readonly Box[] {
  if (words.length === 0) return boxes;
  const lines = toLines(words);
  const can = findCan(words);
  const ghost = findGhost(words);
  const dates = assignDates(boxes, findDates(lines), issueDatePrinted);

  const candidate = (b: Box): Rect | undefined => {
    if (b.id === 'issueDate-ghost') return nearby(b.rect, ghost);
    if (b.zone === 'mrz') return findMrz(lines, b.rect);
    if (b.zone === 'can') return nearby(b.rect, can);
    if (b.id === 'authority-number')
      return nearby(
        b.rect,
        sixDigitWords(words).map((w) => w.bbox),
      );
    return dates.get(b.id);
  };

  return boxes.map((b) => {
    const rect = extend(b.rect, candidate(b));
    return rect === b.rect ? b : { ...b, rect };
  });
}
