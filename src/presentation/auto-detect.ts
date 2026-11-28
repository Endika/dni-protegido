import {
  detectAgreedModel,
  otherSide,
  readSides,
  settleFaces as settle,
} from '../application/read-card';
import { templateFor, type Model } from '../domain/masking/templates';
import { coverReading } from '../domain/ocr/cover';
import type { OcrEngine } from '../domain/ocr/match';
import type { Box, Rect } from '../domain/masking/boxes';
import {
  boxesFor,
  flow,
  sidesOf,
  turnStraightened,
  type Draft,
  type Side,
} from './flow';

const stay: Record<Side, Side> = { front: 'front', back: 'back' };
const moved: Record<Side, Side> = { front: 'back', back: 'front' };

const sameRect = (a: Rect, b: Rect) =>
  a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;

/**
 * The person's choices over the template of a new model or arrangement: a zone's
 * switch carries over by zone (covered if any box of it was), the zones they
 * added stay with the photo they drew them on, and, when the model stays, the
 * template boxes they moved or resized travel with their photo. The template
 * boxes of a new model replace the old ones, geometry included.
 * `from` names the old slot of each photo.
 */
function carryChoices(
  old: Draft['boxes'],
  oldModel: Model,
  fresh: Draft['boxes'],
  model: Model,
  from: Record<Side, Side>,
): Draft['boxes'] {
  const carry = (side: Side): readonly Box[] => {
    const before = old[from[side]];
    const pristine = new Map(
      templateFor(oldModel, from[side]).map((b) => [b.id, b.rect]),
    );
    const switches = new Map<string, boolean>();
    for (const b of before)
      switches.set(b.zone, (switches.get(b.zone) ?? false) || b.on);
    const byId = new Map(before.map((b) => [b.id, b]));
    return [
      ...fresh[side].map((b) => {
        const was = byId.get(b.id);
        const rect =
          model === oldModel &&
          was &&
          pristine.has(b.id) &&
          !sameRect(was.rect, pristine.get(b.id)!)
            ? was.rect
            : b.rect;
        return { ...b, rect, on: switches.get(b.zone) ?? b.on };
      }),
      ...before.filter((b) => b.zone === 'custom'),
    ];
  };
  return { front: carry('front'), back: carry('back') };
}

/**
 * The template of `model` for each side, grown over whatever the reading of that
 * side found. With `from`, what the person chose in the boxes so far is kept.
 */
export function applyModel(
  draft: Draft,
  model: Model,
  from?: Record<Side, Side>,
): void {
  const before = draft.boxes;
  const oldModel = draft.model;
  draft.model = model;
  const base = {
    front: templateFor(model, draft.faces.front),
    back: templateFor(model, draft.faces.back),
  };
  const start = from ? carryChoices(before, oldModel, base, model, from) : base;
  draft.boxes = {
    front: coverReading(
      start.front,
      draft.faces.front,
      model,
      draft.words.front ?? [],
    ),
    back: coverReading(
      start.back,
      draft.faces.back,
      model,
      draft.words.back ?? [],
    ),
  };
  if (!draft.boxes[draft.side].some((b) => b.id === draft.selected))
    draft.selected = undefined;
}

/** Keeps the boxes as they are (the user may already have moved some) and only widens them. */
function growOverReading(draft: Draft): void {
  draft.boxes = {
    front: coverReading(
      draft.boxes.front,
      draft.faces.front,
      draft.model,
      draft.words.front ?? [],
    ),
    back: coverReading(
      draft.boxes.back,
      draft.faces.back,
      draft.model,
      draft.words.back ?? [],
    ),
  };
}

function swapSlots(draft: Draft): void {
  const { front, back } = flow.sides;
  flow.sides = {
    ...(back && { front: back }),
    ...(front && { back: front }),
  };
  const cards = flow.cards;
  if (cards) {
    const { front: f, back: b } = cards;
    delete cards.front;
    delete cards.back;
    if (b) cards.front = b;
    if (f) cards.back = f;
  }
  draft.words = {
    ...(draft.words.back && { front: draft.words.back }),
    ...(draft.words.front && { back: draft.words.front }),
  };
  draft.turned = draft.turned.map(otherSide);
  draft.swapped = true;
}

/** Puts each photo in the slot of the face it shows, and gives every slot the face it holds. */
function settleFaces(draft: Draft): boolean {
  const settled = settle(draft.kind, draft.words);
  if (settled.swap) {
    swapSlots(draft);
    if (draft.facesConfirmed) {
      draft.facesConfirmed = false;
      draft.facesContradicted = true;
    }
  }
  if (settled.faces) draft.faces = settled.faces;
  draft.unread = settled.unread;
  draft.facesUnverified = settled.facesUnverified;
  return settled.swap;
}

type Frames = NonNullable<Draft['readingOf']>;

/** What the reading is about: each slot's photo and corners. */
function framesNow(): Frames {
  const { front, back } = flow.sides;
  return {
    front: front?.raster,
    back: back?.raster,
    quads: JSON.stringify([front?.quad, back?.quad]),
  };
}

/** The sides whose photo is still the one the reading was about. */
const samePhotos = (a: Frames, b: Frames): Record<Side, boolean> => ({
  front: a.front === b.front,
  back: a.back === b.back,
});

const sameFrames = (a: Frames, b: Frames) =>
  a.front === b.front && a.back === b.back && a.quads === b.quads;

/** Whether the photos or corners changed since the reading started, so it has to start again. */
export function readingIsStale(draft: Draft): boolean {
  return (
    draft.reading !== undefined && !sameFrames(draft.readingOf!, framesNow())
  );
}

/**
 * Reads both sides once, quietly, and picks the template that fits what is printed.
 * Any failure (engine missing, offline and uncached) leaves the default template.
 * New corners, another candidate or a turn start a new reading; nothing an older one
 * finds is kept, but the person's zones stay and are only widened. Other photos
 * are another card: that side's boxes go back to the template, the other side keeps its own.
 */
export function readCards(draft: Draft, ocr: OcrEngine): Promise<void> {
  if (draft.reading && !readingIsStale(draft)) return draft.reading;
  if (draft.readingOf && !sameFrames(draft.readingOf, framesNow())) {
    restart(draft, samePhotos(draft.readingOf, framesNow()));
  }
  const run = ++draft.readingRun;
  draft.readingPending = true;
  draft.readingSlow = false;
  draft.readingOf = framesNow();
  draft.reading = read(draft, ocr, run).finally(() => {
    if (draft.readingRun === run) draft.readingPending = false;
  });
  return draft.reading;
}

function restart(draft: Draft, keep: Record<Side, boolean>): void {
  draft.words = {};
  draft.faces = { front: 'front', back: 'back' };
  draft.unread = [];
  draft.turned = [];
  draft.swapped = false;
  draft.modelDetected = false;
  draft.facesUnverified = false;
  draft.facesConfirmed = false;
  draft.facesContradicted = false;
  const template = boxesFor(draft.model);
  draft.boxes = {
    front: keep.front ? draft.boxes.front : template.front,
    back: keep.back ? draft.boxes.back : template.back,
  };
}

/**
 * The person says which photo is which face: as they are, or swapped. A
 * swap is their decision, so a reading still running is dropped; a plain
 * confirmation lets it carry on and still put the faces right.
 */
export function confirmFaces(draft: Draft, swap: boolean): void {
  if (swap) {
    const swapped = draft.swapped;
    swapSlots(draft);
    draft.swapped = swapped;
    draft.faces = { front: 'front', back: 'back' };
    draft.unread = draft.unread.map(otherSide);
    abandonReading(draft, false);
    draft.readingOf = framesNow();
    applyModel(draft, draft.model, moved);
  }
  draft.facesConfirmed = true;
  draft.facesContradicted = false;
}

/**
 * Stops waiting for the reading: whatever it finds afterwards changes nothing.
 * With `retry`, the next `readCards` reads again; without it, the person decides.
 */
export function abandonReading(draft: Draft, retry: boolean): void {
  draft.readingRun++;
  if (retry) {
    draft.reading = undefined;
    draft.readingPending = true;
  } else {
    draft.readingPending = false;
  }
}

async function read(draft: Draft, ocr: OcrEngine, run: number): Promise<void> {
  const cards = flow.cards;
  if (!cards) return;
  let found;
  try {
    found = await readSides(
      {
        kind: draft.kind,
        cards,
        framed: { ...flow.sides },
        fixed: sidesOf(draft.kind).filter((s) => flow.sides[s]?.turnedByUser),
      },
      ocr,
    );
  } catch {
    if (draft.readingRun === run) draft.facesUnverified = true;
    return;
  }
  if (draft.readingRun !== run || flow.cards !== cards) return;
  if (!sameFrames(draft.readingOf!, framesNow())) return;
  for (const side of sidesOf(draft.kind)) {
    const read = found[side];
    if (!read) continue;
    const { words, turns } = read;
    draft.words[side] = words;
    if (turns === 0) continue;
    turnStraightened(side, turns, false);
    draft.turned.push(side);
  }
  const swapped = settleFaces(draft);
  const from = swapped ? moved : stay;
  draft.readingOf = framesNow();
  const reframed =
    draft.swapped || sidesOf(draft.kind).some((s) => draft.faces[s] !== s);
  if (draft.modelChosen) {
    if (reframed) applyModel(draft, draft.model, from);
    else growOverReading(draft);
    return;
  }
  const model = detectAgreedModel(draft.faces, draft.words);
  draft.modelDetected = model !== undefined;
  if (model && model !== draft.model) applyModel(draft, model, from);
  else if (reframed) applyModel(draft, draft.model, from);
  else growOverReading(draft);
}
