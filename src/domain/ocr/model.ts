import type { Model, Side } from '../masking/templates';
import { isMrzText, toLines, type OcrWord } from './match';

const normalise = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, '');

/** The words as lines of text, top to bottom, so a label never runs into the line below it. */
const lineTexts = (words: readonly OcrWord[]): string[] =>
  toLines(words).map((line) =>
    line.words
      .map((w) => normalise(w.text))
      .filter(Boolean)
      .join(' '),
  );

/** «FECHA DE NACIMIENTO» is printed on the 3.0 and on the 2.0 alike, so it tells nothing. */
const FRONT_RULES: readonly (readonly [RegExp, Model])[] = [
  [/\bREINO\b|\bEMISION\b/, 'dni4'],
  [
    /\bVALIDO HASTA\b|\bDNI NUM\b|\bIDESP\b|\b(PRIMER|SEGUNDO) APELLIDO\b/,
    'dnie2',
  ],
  [/\bNUM SOPORT\b|\bVALIDEZ\b/, 'dni3'],
];

const ADDRESS_LEFT_OF_DNI4 = 0.2;

/** Where a printed label starts: its first word, when the words of the label follow each other on one line. */
function find(words: readonly OcrWord[], label: string) {
  const labelWords = label.split(' ');
  for (const line of toLines(words)) {
    for (let i = 0; i + labelWords.length <= line.words.length; i++) {
      const run = line.words.slice(i, i + labelWords.length);
      if (run.every((w, k) => normalise(w.text) === labelWords[k])) {
        return { x: run[0]!.bbox.x, y: run[0]!.bbox.y };
      }
    }
  }
  return undefined;
}

/** Front: the first rule whose label is printed on a line decides. */
function frontModel(words: readonly OcrWord[]): Model | undefined {
  const lines = lineTexts(words);
  return FRONT_RULES.find(([rule]) =>
    lines.some((line) => rule.test(line)),
  )?.[1];
}

/** Back: the order of the labels tells the 2006 card apart, the address column the 2015 from the 2021. */
function backModel(words: readonly OcrWord[]): Model | undefined {
  const birthplace = find(words, 'LUGAR DE NACIMIENTO');
  const address = find(words, 'DOMICILIO');
  if (birthplace && (!address || birthplace.y < address.y)) return 'dnie2';
  if (!address) return undefined;
  return address.x < ADDRESS_LEFT_OF_DNI4 ? 'dni3' : 'dni4';
}

const READERS: Record<Side, (words: readonly OcrWord[]) => Model | undefined> =
  { front: frontModel, back: backModel };

/**
 * The DNI model a side's printed text points to, or undefined when it is not
 * enough to tell (the default template stays).
 */
export function detectModel(
  side: Side,
  words: readonly OcrWord[],
): Model | undefined {
  return READERS[side](words);
}

const BACK_LABELS = [
  /\bDOMICILIO\b/,
  /\bLUGAR DE NACIMIENTO\b/,
  /\bHIJO ?A? DE\b/,
  /\bEQUIPO\b/,
  /\bLUGAR DE DOMICILIO\b/,
];
const FRONT_LABELS = [
  /\bREINO\b/,
  /\bAPELLIDOS?\b/,
  /\bNOMBRE\b/,
  /\bVALIDEZ\b/,
  /\bVALIDO HASTA\b/,
  /\bDNI NUM\b/,
  /\bNUM SOPORTE?\b/,
  /\bEMISION\b/,
  /\bNACIONALIDAD\b/,
];

/**
 * Which face of the card a reading shows: a line of the MRZ settles it as the
 * back; otherwise the printed labels vote, and a tie says nothing.
 */
export function faceOf(words: readonly OcrWord[]): Side | undefined {
  if (words.some((w) => isMrzText(w.text))) return 'back';
  const lines = lineTexts(words);
  const votes = (labels: readonly RegExp[]) =>
    labels.filter((label) => lines.some((line) => label.test(line))).length;
  const [back, front] = [votes(BACK_LABELS), votes(FRONT_LABELS)];
  if (back > front) return 'back';
  return front > back ? 'front' : undefined;
}

/**
 * The face each slot shows. A slot the reading could not place keeps the face
 * of its position, unless the other slot shows that very face: then it shows
 * the other one. Two slots never share a face because one of them is unread.
 */
export function slotFaces(
  seen: Readonly<Record<Side, Side | undefined>>,
): Record<Side, Side> {
  const placed = (slot: Side, other: Side): Side =>
    seen[slot] ?? (seen[other] === slot ? other : slot);
  return { front: placed('front', 'back'), back: placed('back', 'front') };
}
