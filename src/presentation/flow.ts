import { DEFAULT_QR, type QrOptions } from '../application/export-layout';
import type { ImagePart, ShareChoice } from '../application/protect-copy';
import { otherSide, sidesOf } from '../application/read-card';
import { newCode } from '../domain/copy-code/code';
import { dataPageFirst } from '../domain/geometry/data-page';
import { detectCards, type Detection } from '../domain/geometry/detect-card';
import type { DocKind } from '../domain/geometry/document';
import {
  centreOf,
  initialFraming,
  type Framing,
} from '../domain/geometry/framing';
import { warpToCard } from '../domain/geometry/homography';
import { turnedQuad, type Quad } from '../domain/geometry/quad';
import type { Raster } from '../domain/image/pixels';
import type { Box } from '../domain/masking/boxes';
import type { OcrWord } from '../domain/ocr/match';
import { templateFor, type Model } from '../domain/masking/templates';
import { DEFAULT_OPACITY } from '../domain/watermark/layout';
import type { BwMode } from './components';
import type { MessageKey } from './i18n';

export type Side = 'front' | 'back';

export interface SideState {
  raster: Raster;
  quad: Quad;
  framing: Framing;
  /** Whether the user has moved a corner, picked a card or confirmed the corners since the photo arrived. */
  adjusted: boolean;
  /** Whether the user has moved a corner or picked a card: only then do corners nobody detected sit where a person put them. */
  placed: boolean;
  /** Quarter turns clockwise applied to the corner names since the photo arrived. */
  turns: number;
  /** The person turned this photo: the reading never turns it again. */
  turnedByUser: boolean;
  /** The photo came after another one, from "add the other face": retaking it keeps that context. */
  added: boolean;
}

export interface Draft {
  kind: DocKind;
  model: Model;
  mode: BwMode;
  boxes: { front: readonly Box[]; back: readonly Box[] };
  /** The model came from reading the card, and the user has not chosen one since. */
  modelDetected: boolean;
  /** The user picked the model by hand; reading the card never overrides that. */
  modelChosen: boolean;
  /** What the automatic reading of each side found, kept so a template change can reuse it. */
  words: Partial<Record<Side, readonly OcrWord[]>>;
  /** Which face of the card each slot holds, as the reading found it; the slot's own face until then. */
  faces: Record<Side, Side>;
  /** The reading found the two photos in the wrong order and swapped them. */
  swapped: boolean;
  /** The automatic reading has not finished. */
  readingPending: boolean;
  /** Sides the automatic reading turned to stand upright. */
  turned: Side[];
  /** The automatic reading of both sides, started when the review opens and again when the photos or corners change. */
  reading: Promise<void> | undefined;
  /** Counts readings started or abandoned; only the latest one may change the draft. */
  readingRun: number;
  /** The photos and corners the reading was about. */
  readingOf:
    | { front: Raster | undefined; back: Raster | undefined; quads: string }
    | undefined;
  /** Slots where the reading found no text of the card. */
  unread: Side[];
  /** The reading ran past its patience and is still going: the person checks the faces meanwhile. */
  readingSlow: boolean;
  /** Nothing the reading found says which photo is which face: it failed, or neither side was recognised. */
  facesUnverified: boolean;
  /** The person looked at both photos and confirmed (or swapped) which face each one is. */
  facesConfirmed: boolean;
  /** The reading swapped the photos after the person had confirmed them the other way. */
  facesContradicted: boolean;
  purpose: string;
  recipient: string;
  /** yyyy-mm-dd, as a date input holds it. */
  date: string;
  opacity: number;
  /** The QR seal of this copy only; it starts as the default every time. */
  qr: QrOptions;
  share: ShareChoice;
  /** The person chose what to send in the summary; until then the share follows the faces that exist. */
  sharePicked: boolean;
  /** Reserved up front so the seal card can show it before protecting. */
  code: number;
  /** The side shown in the review step, and the box being adjusted on it. */
  side: Side;
  selected: string | undefined;
}

export interface Result {
  code: number;
  images: readonly Raster[];
  parts: readonly ImagePart[];
  kind: DocKind;
  /** The person asked for the seal. */
  sealRequested: boolean;
  sealed: boolean;
  files: Promise<File[]> | undefined;
  /** Whether the copy was shared or saved in this session. */
  delivered: boolean;
}

export interface Flow {
  /** What the person is protecting; it survives a restart, so a second passport needs no second choice. */
  kind: DocKind;
  sides: Partial<Record<Side, SideState>>;
  /** The straightened cards the person has given: a passport has only a `front`, a DNI has either face or both. */
  cards: Partial<Record<Side, Raster>> | undefined;
  error: 'unreadable' | undefined;
  draft: Draft | undefined;
  result: Result | undefined;
}

export const flow: Flow = {
  kind: 'dni',
  sides: {},
  cards: undefined,
  error: undefined,
  draft: undefined,
  result: undefined,
};

export function setKind(kind: DocKind): void {
  flow.kind = kind;
}

export function resetFlow(): void {
  flow.sides = {};
  flow.cards = undefined;
  flow.error = undefined;
  flow.draft = undefined;
  flow.result = undefined;
}

const pad2 = (n: number) => String(n).padStart(2, '0');

export const toIsoDate = (d: Date): string =>
  `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

/** A local date from yyyy-mm-dd, or null when the text is not a real day. */
export function fromIsoDate(text: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(y, mo - 1, d);
  return date.getFullYear() === y && date.getDate() === d ? date : null;
}

type Base<K extends string> = K extends `${infer B}.passport` ? B : never;

/** The message for the current document: the passport one when it has its own wording, else the DNI one. */
export const forDoc = (
  base: Extract<Base<MessageKey>, MessageKey>,
): MessageKey =>
  flow.kind === 'passport' ? (`${base}.passport` as MessageKey) : base;

/** The sides a document has (a passport shows only its data page) and the one that is not `side`. */
export { otherSide, sidesOf };

export const modelOf = (kind: DocKind): Model =>
  kind === 'passport' ? 'passport' : 'dni4';

/**
 * [step, total] shown in the header. The second face of a DNI is optional and
 * added from the review, so it is not a step of its own.
 */
export const stepOf = (
  step: 'photo' | 'review' | 'fields' | 'summary',
): [number, number] => [
  { photo: 1, review: 2, fields: 3, summary: 4 }[step],
  4,
];

/** The sides the person has given a card for, front first. */
export const presentSides = (
  cards: NonNullable<Flow['cards']>,
): readonly Side[] => sidesOf(flow.kind).filter((side) => cards[side]);

/**
 * What goes out follows the faces that exist: a single face is a single image,
 * and two faces default to both in one image until the person picks otherwise.
 */
export function syncShare(draft: Draft, present: readonly Side[]): void {
  if (draft.kind === 'passport') return;
  const only = present.length === 1 ? present[0] : undefined;
  if (only) draft.share = { sides: only, combined: false };
  else if (!draft.sharePicked) draft.share = { sides: 'both', combined: true };
}

/** The straightened card of `side`; a side the document does not have is a bug in the caller. */
export function cardOf(cards: NonNullable<Flow['cards']>, side: Side): Raster {
  const card = cards[side];
  if (!card) throw new Error(`no ${side} card`);
  return card;
}

export const boxesFor = (model: Model) => ({
  front: templateFor(model, 'front'),
  back: templateFor(model, 'back'),
});

/** The user's choices so far; created once, when the review screen first opens. */
export function ensureDraft(rand: (n: number) => Uint8Array, now: Date): Draft {
  const passport = flow.kind === 'passport';
  flow.draft ??= {
    kind: flow.kind,
    model: modelOf(flow.kind),
    mode: 'bw',
    boxes: boxesFor(modelOf(flow.kind)),
    modelDetected: false,
    modelChosen: passport,
    words: {},
    turned: [],
    faces: { front: 'front', back: 'back' },
    swapped: false,
    readingPending: true,
    reading: undefined,
    readingRun: 0,
    readingOf: undefined,
    unread: [],
    readingSlow: false,
    facesUnverified: false,
    facesConfirmed: false,
    facesContradicted: false,
    purpose: '',
    recipient: '',
    date: toIsoDate(now),
    opacity: DEFAULT_OPACITY,
    qr: { ...DEFAULT_QR },
    share: passport
      ? { sides: 'front', combined: false }
      : { sides: 'both', combined: true },
    sharePicked: false,
    code: newCode(rand),
    side: 'front',
    selected: undefined,
  };
  return flow.draft;
}

export function setSideImage(
  side: Side,
  raster: Raster,
  found: readonly Detection[] = detectCards(raster, flow.kind),
): void {
  const framing = withoutFront(
    side,
    raster,
    pageFirst(raster, initialFraming(raster.w, raster.h, found, flow.kind)),
  );
  flow.sides[side] = {
    raster,
    quad: framing.quad,
    framing,
    adjusted: false,
    placed: false,
    turns: 0,
    turnedByUser: false,
    added: flow.sides[side]?.added ?? !!flow.sides[otherSide(side)],
  };
  flow.cards = undefined;
  flow.error = undefined;
}

/** Of several pages of an open passport, only the ones with a data page's machine-readable lines are offered. */
function pageFirst(raster: Raster, framing: Framing): Framing {
  if (flow.kind !== 'passport' || framing.kind !== 'choose') return framing;
  const candidates = dataPageFirst(raster, framing.candidates);
  return {
    kind: candidates.length > 1 ? 'choose' : 'detected',
    candidates,
    quad: candidates[0]!.quad,
    ...(candidates[0]!.rough && { rough: true }),
  };
}

const sameShape = (a: Raster, b: Raster) => a.w === b.w && a.h === b.h;

/**
 * A face never starts on the card the other one already uses: when the same
 * photo comes in again, the first offered card that is not the other's wins.
 */
function withoutFront(side: Side, raster: Raster, framing: Framing): Framing {
  const front = flow.sides[otherSide(side)];
  if (!front || !sameShape(front.raster, raster)) return framing;
  const used = nearestCandidate(framing.candidates, front.quad);
  const other = framing.candidates.find((_, i) => i !== used);
  return other ? { ...framing, quad: other.quad } : framing;
}

/** The offered card nearest to `quad`. */
export function nearestCandidate(
  candidates: readonly Detection[],
  quad: Quad,
): number {
  const from = centreOf(quad);
  const gap = (d: Detection) => {
    const c = centreOf(d.quad);
    return Math.hypot(c.x - from.x, c.y - from.y);
  };
  return candidates.reduce(
    (best, d, i) => (gap(d) < gap(candidates[best]!) ? i : best),
    0,
  );
}

/** Whether `side` can be taken from the other side's photo, because it showed several cards. */
export function otherSideHasMoreCards(side: Side): boolean {
  return (flow.sides[otherSide(side)]?.framing.candidates.length ?? 0) > 1;
}

/** `side` is the other card in the photo of the other side. */
export function useOtherPhotoFor(side: Side): void {
  const from = flow.sides[otherSide(side)];
  if (!from) return;
  const { candidates } = from.framing;
  const used = nearestCandidate(candidates, from.quad);
  const other = candidates.find((_, i) => i !== used) ?? candidates[0]!;
  flow.sides[side] = {
    raster: from.raster,
    quad: other.quad,
    framing: { ...from.framing, quad: other.quad },
    adjusted: false,
    placed: false,
    turns: 0,
    turnedByUser: false,
    added: true,
  };
  flow.cards = undefined;
  flow.error = undefined;
}

/**
 * Turns the card clockwise by renaming its corners; the straightened cards are
 * redone when the flow next warps them. A turn by the reading is not the
 * person checking the corners, so it leaves `adjusted` alone.
 */
export function rotateSide(side: Side, quarters = 1, byUser = true): void {
  const state = flow.sides[side];
  if (!state) return;
  state.quad = turnedQuad(state.quad, quarters);
  state.turns = (state.turns + quarters) % 4;
  if (byUser) {
    state.adjusted = true;
    state.turnedByUser = true;
  }
}

/** The same turn, applied at once to a straightened card that is already on screen. */
export function turnStraightened(
  side: Side,
  quarters: number,
  byUser = true,
): void {
  rotateSide(side, quarters, byUser);
  const state = flow.sides[side];
  if (state && flow.cards)
    flow.cards[side] = warpToCard(state.raster, state.quad, flow.kind);
}

export function sideOf(state: Record<string, unknown> | undefined): Side {
  return state?.['side'] === 'back' ? 'back' : 'front';
}
