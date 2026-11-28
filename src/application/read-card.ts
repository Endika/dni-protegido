import type { DocKind } from '../domain/geometry/document';
import { warpToCard } from '../domain/geometry/homography';
import { turnedQuad, type Point, type Quad } from '../domain/geometry/quad';
import type { Raster } from '../domain/image/pixels';
import type { Model, Side } from '../domain/masking/templates';
import type { OcrEngine, OcrWord } from '../domain/ocr/match';
import { detectModel, faceOf, slotFaces } from '../domain/ocr/model';
import {
  chooseTurns,
  isUpright,
  scoreReading,
  turnsToTry,
  type Reading,
} from '../domain/ocr/orientation';

export const otherSide = (s: Side): Side => (s === 'front' ? 'back' : 'front');

export const sidesOf = (kind: DocKind): readonly Side[] =>
  kind === 'passport' ? ['front'] : ['front', 'back'];

export interface FramedSide {
  raster: Raster;
  quad: Quad;
}

export interface SideReading {
  words: readonly OcrWord[];
  turns: number;
}

export interface ReadInput {
  kind: DocKind;
  /** The straightened card of each side. */
  cards: Partial<Record<Side, Raster>>;
  /** The photo and corners each card was cut from. */
  framed: Partial<Record<Side, FramedSide>>;
  /** Sides whose orientation the person set: read as they stand. */
  fixed?: readonly Side[];
}

/**
 * Reads a side as it stands and, when nothing identifies it, turned the other
 * ways (at most four passes), then keeps the turn that read best.
 */
async function readUpright(
  card: Raster,
  framed: FramedSide | undefined,
  kind: DocKind,
  ocr: OcrEngine,
  fixed: boolean,
): Promise<SideReading> {
  if (!framed || fixed) return { words: await ocr.recognize(card), turns: 0 };
  const tried: { reading: Reading; words: readonly OcrWord[] }[] = [];
  const [a, b, c] = framed.quad;
  const length = (p: Point, q: Point) => Math.hypot(q.x - p.x, q.y - p.y);
  for (const turns of turnsToTry(length(a!, b!), length(b!, c!))) {
    const turned =
      turns === 0
        ? card
        : warpToCard(framed.raster, turnedQuad(framed.quad, turns), kind);
    const words = await ocr.recognize(turned);
    const reading = scoreReading(turns, words);
    tried.push({ reading, words });
    if (isUpright(reading)) break;
  }
  const turns = chooseTurns(tried.map((t) => t.reading));
  return { words: tried.find((t) => t.reading.turns === turns)!.words, turns };
}

/** Reads every side in turn; throws when the engine fails or a card is missing. */
export async function readSides(
  i: ReadInput,
  ocr: OcrEngine,
): Promise<Partial<Record<Side, SideReading>>> {
  const found: Partial<Record<Side, SideReading>> = {};
  const present = sidesOf(i.kind).filter((side) => i.cards[side]);
  if (present.length === 0) throw new Error('no card to read');
  for (const side of present) {
    found[side] = await readUpright(
      i.cards[side]!,
      i.framed[side],
      i.kind,
      ocr,
      i.fixed?.includes(side) ?? false,
    );
  }
  return found;
}

const TEXT_CONFIDENCE = 60;
const TEXT_WORDS = 4;

/**
 * Whether a side reads as printed text at all: a few confident words. A card
 * whose labels were missed still reads like this; a frame over a table does not.
 */
const readsCard = (words: readonly OcrWord[]) =>
  words.filter(
    (w) =>
      (w.confidence ?? 100) >= TEXT_CONFIDENCE &&
      w.text.replace(/[^\p{L}\p{N}]/gu, '').length >= 3,
  ).length >= TEXT_WORDS;

export interface Settlement {
  /** The two photos are in the wrong slots. */
  swap: boolean;
  /** The face each slot holds; absent when the reading says nothing about it. */
  faces?: Record<Side, Side>;
  /** Slots where the reading found no text of the card. */
  unread: Side[];
  facesUnverified: boolean;
}

/**
 * Which face each slot shows, from the words read in each slot (before any
 * swap). A slot with no words has no photo: it is never unread or unverified.
 */
export function settleFaces(
  kind: DocKind,
  words: Partial<Record<Side, readonly OcrWord[]>>,
): Settlement {
  if (kind === 'passport') {
    const front = words.front ?? [];
    return {
      swap: false,
      unread: faceOf(front) !== undefined || readsCard(front) ? [] : ['front'],
      facesUnverified: false,
    };
  }
  const present = sidesOf(kind).filter((s) => words[s] !== undefined);
  const seen = {
    front: faceOf(words.front ?? []),
    back: faceOf(words.back ?? []),
  };
  const faces = slotFaces(seen);
  const swap = faces.front === 'back' && faces.back === 'front';
  const unread = present.filter(
    (s) => seen[s] === undefined && !readsCard(words[s]!),
  );
  return {
    swap,
    faces: swap ? { front: 'front', back: 'back' } : faces,
    unread: swap ? unread.map(otherSide) : unread,
    facesUnverified: present.every((s) => seen[s] === undefined),
  };
}

/** The model the two sides point to; when they point to different ones, nobody can say. */
export function detectAgreedModel(
  faces: Record<Side, Side>,
  words: Partial<Record<Side, readonly OcrWord[]>>,
): Model | undefined {
  const front = detectModel(faces.front, words.front ?? []);
  const back = detectModel(faces.back, words.back ?? []);
  return front && back && front !== back ? undefined : (front ?? back);
}
