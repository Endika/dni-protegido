import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Detection } from '../domain/geometry/detect-card';
import type { Quad } from '../domain/geometry/quad';
import { makePassportPage } from '../../tests/support/passport';
import { DEFAULT_QR, pasteAt } from '../application/export-layout';
import {
  boxesFor,
  cardOf,
  ensureDraft,
  flow,
  forDoc,
  fromIsoDate,
  nearestCandidate,
  resetFlow,
  rotateSide,
  setKind,
  sideOf,
  sidesOf,
  stepOf,
  turnStraightened,
  setSideImage,
  toIsoDate,
  otherSideHasMoreCards,
  presentSides,
  syncShare,
  useOtherPhotoFor,
} from './flow';

const raster = (w: number, h: number) => ({
  w,
  h,
  data: new Uint8ClampedArray(w * h * 4),
});

const blank = (w: number, h: number) => ({
  w,
  h,
  data: new Uint8ClampedArray(w * h * 4).fill(255),
});

const rect = (x0: number, y0: number, x1: number, y1: number): Quad => [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
];
const found = (quad: Quad): Detection => ({ quad, confidence: 0.9 });
const two = [found(rect(50, 50, 450, 300)), found(rect(500, 50, 900, 300))];

describe('cards sharing one photo', () => {
  beforeEach(resetFlow);

  it('offers the same photo for the back only when the front showed several cards', () => {
    setSideImage('front', raster(1000, 700), [two[0]!]);
    expect(otherSideHasMoreCards('back')).toBe(false);
    setSideImage('front', raster(1000, 700), two);
    expect(otherSideHasMoreCards('back')).toBe(true);
    expect(otherSideHasMoreCards('front')).toBe(false);
  });

  it('takes the other card for the back, on the same raster', () => {
    setSideImage('front', raster(1000, 700), two);
    const front = flow.sides.front!;
    front.quad = two[1]!.quad;
    useOtherPhotoFor('back');
    expect(flow.sides.back?.raster).toBe(front.raster);
    expect(flow.sides.back?.quad).toBe(two[0]!.quad);
    expect(flow.sides.back?.framing.kind).toBe('choose');
    expect(flow.sides.back).toMatchObject({
      adjusted: false,
      placed: false,
      turns: 0,
      turnedByUser: false,
      added: true,
    });
  });

  it('never starts the back on the card the front uses, when the same photo comes in again', () => {
    setSideImage('front', raster(1000, 700), two);
    setSideImage('back', raster(1000, 700), two);
    expect(flow.sides.back?.quad).toBe(two[1]!.quad);
    expect(flow.sides.back?.framing.kind).toBe('choose');
    flow.sides.front!.quad = two[1]!.quad;
    setSideImage('back', raster(1000, 700), two);
    expect(flow.sides.back?.quad).toBe(two[0]!.quad);
  });

  it('leaves the back alone for a photo of another size or with one card', () => {
    setSideImage('front', raster(1000, 700), two);
    setSideImage('back', raster(800, 600), two);
    expect(flow.sides.back?.quad).toBe(two[0]!.quad);
    setSideImage('back', raster(1000, 600), two);
    expect(flow.sides.back?.quad).toBe(two[0]!.quad);
    setSideImage('back', raster(800, 700), two);
    expect(flow.sides.back?.quad).toBe(two[0]!.quad);
    setSideImage('back', raster(1000, 700), [two[0]!]);
    expect(flow.sides.back?.quad).toBe(two[0]!.quad);
  });

  it('marks only the photo that came second as added, and keeps the mark when either is retaken', () => {
    setSideImage('front', raster(1000, 700), [two[0]!]);
    expect(flow.sides.front!.added).toBe(false);
    setSideImage('back', raster(1000, 700), [two[0]!]);
    expect(flow.sides.back!.added).toBe(true);
    setSideImage('front', raster(900, 700), [two[0]!]);
    expect(flow.sides.front!.added).toBe(false);
    setSideImage('back', raster(900, 700), [two[0]!]);
    expect(flow.sides.back!.added).toBe(true);
    resetFlow();
    setSideImage('front', raster(1000, 700), two);
    useOtherPhotoFor('back');
    expect(flow.sides.back!.added).toBe(true);
    expect(flow.sides.front!.added).toBe(false);
  });

  it('does nothing without a photo to take it from', () => {
    useOtherPhotoFor('back');
    expect(flow.sides.back).toBeUndefined();
  });

  it('works the other way round: a front taken from the photo of a back', () => {
    setSideImage('back', raster(1000, 700), two);
    flow.sides.back!.quad = two[0]!.quad;
    useOtherPhotoFor('front');
    expect(flow.sides.front?.raster).toBe(flow.sides.back!.raster);
    expect(flow.sides.front?.quad).toBe(two[1]!.quad);
    setSideImage('front', raster(1000, 700), two);
    expect(flow.sides.front?.quad).toBe(two[1]!.quad);
  });

  it('finds the offered card nearest to a quad, in both directions, and keeps the first of two equally near', () => {
    expect(nearestCandidate(two, rect(520, 60, 880, 290))).toBe(1);
    expect(nearestCandidate(two, rect(60, 60, 440, 290))).toBe(0);
    const stacked = [
      found(rect(50, 50, 450, 150)),
      found(rect(50, 350, 450, 450)),
    ];
    expect(nearestCandidate(stacked, rect(60, 340, 440, 440))).toBe(1);
    expect(nearestCandidate(two, rect(275, 50, 675, 300))).toBe(0);
  });
});

describe('turning a card', () => {
  beforeEach(resetFlow);

  it('renames the corners a quarter clockwise and counts the turns', () => {
    setSideImage('front', raster(1000, 700), [found(rect(100, 100, 600, 400))]);
    const before = flow.sides.front!.quad;
    rotateSide('front');
    expect(flow.sides.front!.quad).toEqual([
      before[3],
      before[0],
      before[1],
      before[2],
    ]);
    expect(flow.sides.front!.turns).toBe(1);
    expect(flow.sides.front!.adjusted).toBe(true);
    rotateSide('front', 3);
    expect(flow.sides.front!.quad).toEqual(before);
    expect(flow.sides.front!.turns).toBe(0);
  });

  it("marks a turn by the person as final, and leaves the reading's own turns open", () => {
    setSideImage('front', raster(1000, 700), [found(rect(100, 100, 600, 400))]);
    expect(flow.sides.front!.turnedByUser).toBe(false);
    rotateSide('front', 1, false);
    expect(flow.sides.front!.turnedByUser).toBe(false);
    rotateSide('front');
    expect(flow.sides.front!.turnedByUser).toBe(true);
  });

  it('ignores a side that has no photo', () => {
    rotateSide('back');
    expect(flow.sides.back).toBeUndefined();
  });

  it('redoes a straightened card that is already on screen, and only for a side with a photo', () => {
    setSideImage('front', raster(1000, 700), [found(rect(100, 100, 600, 400))]);
    const card = raster(4, 4);
    flow.cards = { front: card, back: card };
    turnStraightened('front', 2);
    expect(flow.cards.front).not.toBe(card);
    expect(flow.cards.front!.w).toBe(1712);
    expect(flow.cards.back).toBe(card);
    expect(flow.sides.front!.turnedByUser).toBe(true);
    turnStraightened('back', 1);
    expect(flow.cards.back).toBe(card);
    flow.cards = undefined;
    turnStraightened('front', 1);
    expect(flow.cards).toBeUndefined();
  });
});

describe('flow state', () => {
  beforeEach(resetFlow);

  it('starts empty, on a DNI', () => {
    expect(flow).toEqual({ kind: 'dni', sides: {} });
  });

  it('sets the corners 10 % inside the image when a photo arrives', () => {
    setSideImage('front', raster(1000, 500));
    expect(flow.sides.front?.quad).toEqual([
      { x: 100, y: 50 },
      { x: 900, y: 50 },
      { x: 900, y: 450 },
      { x: 100, y: 450 },
    ]);
  });

  it('starts from what the detector found, not yet confirmed by the user', () => {
    setSideImage('front', raster(1000, 700), [found(rect(100, 100, 600, 400))]);
    expect(flow.sides.front?.framing.kind).toBe('detected');
    expect(flow.sides.front?.quad).toEqual(rect(100, 100, 600, 400));
    expect(flow.sides.front).toMatchObject({
      adjusted: false,
      placed: false,
      turns: 0,
      turnedByUser: false,
      added: false,
    });
  });

  it('keeps the front when the back is captured', () => {
    const front = raster(10, 10);
    setSideImage('front', front);
    setSideImage('back', raster(20, 20));
    expect(flow.sides.front?.raster).toBe(front);
  });

  it('forgets everything on reset', () => {
    setSideImage('front', raster(10, 10));
    flow.error = 'unreadable';
    resetFlow();
    expect(flow.sides.front).toBeUndefined();
    expect(flow.error).toBeUndefined();
  });
});

describe('draft', () => {
  beforeEach(resetFlow);
  const rand = (n: number) => new Uint8Array(n).fill(7);

  it('starts in black and white, both sides, with the default opacity', () => {
    const d = ensureDraft(rand, new Date(2026, 10, 26));
    expect(d).toMatchObject({
      kind: 'dni',
      model: 'dni4',
      mode: 'bw',
      opacity: 0.35,
      date: '2026-11-26',
      qr: DEFAULT_QR,
      share: { sides: 'both', combined: true },
      faces: { front: 'front', back: 'back' },
      words: {},
      turned: [],
      unread: [],
      purpose: '',
      recipient: '',
      side: 'front',
      readingPending: true,
      readingRun: 0,
    });
    expect(d.boxes).toEqual(boxesFor('dni4'));
    for (const flag of [
      'modelDetected',
      'modelChosen',
      'swapped',
      'readingSlow',
      'facesUnverified',
      'facesConfirmed',
      'facesContradicted',
      'sharePicked',
    ] as const) {
      expect(d[flag], flag).toBe(false);
    }
  });

  it('is created once and survives until the flow is reset', () => {
    const first = ensureDraft(rand, new Date(2026, 10, 26));
    first.purpose = 'alquiler';
    expect(ensureDraft(rand, new Date(2030, 0, 1)).purpose).toBe('alquiler');
    resetFlow();
    expect(flow.draft).toBeUndefined();
    expect(flow.result).toBeUndefined();
  });
});

describe('dates', () => {
  it('round-trips a local date', () => {
    expect(toIsoDate(fromIsoDate('2026-02-28')!)).toBe('2026-02-28');
  });

  it('rejects text that is not a real day', () => {
    expect(fromIsoDate('')).toBeNull();
    expect(fromIsoDate('2026-02-30')).toBeNull();
    expect(fromIsoDate('26/11/2026')).toBeNull();
    expect(fromIsoDate('2026-13-01')).toBeNull();
    expect(fromIsoDate('0026-01-01')).toBeNull();
    expect(fromIsoDate('x2026-02-28')).toBeNull();
    expect(fromIsoDate('2026-02-28x')).toBeNull();
  });
});

describe('a passport photo', () => {
  beforeEach(() => {
    resetFlow();
    setKind('passport');
  });
  afterEach(() => setKind('dni'));

  it('a photo cropped to the TD3 shape is already on its edges, the ID-1 shape is not, and a table keeps only the pages with machine-readable lines', () => {
    setSideImage('front', raster(1250, 880), []);
    expect(flow.sides.front!.framing.kind).toBe('edges');
    setSideImage('front', raster(1585, 1000), []);
    expect(flow.sides.front!.framing.kind).toBe('manual');
    setKind('passport');
    setSideImage('front', table, [first, bare]);
    const framing = flow.sides.front!.framing;
    expect(framing.kind).toBe('detected');
    expect(framing.candidates).toEqual([first]);
    expect(framing.quad).toBe(first.quad);
    expect(framing).not.toHaveProperty('rough');
    setKind('dni');
    setSideImage('front', table, [first, bare]);
    expect(flow.sides.front!.framing.candidates).toHaveLength(2);
    setKind('passport');
    setSideImage('front', table, [{ ...first, rough: true }, second]);
    const rough = flow.sides.front!.framing;
    expect(rough.kind).toBe('choose');
    expect(rough.candidates).toHaveLength(2);
    expect(rough.rough).toBe(true);
  });

  it('has a front only and a shorter way through the steps, and words its messages for the document', () => {
    expect(sidesOf('passport')).toEqual(['front']);
    expect(sidesOf('dni')).toEqual(['front', 'back']);
    setKind('dni');
    expect(forDoc('frame.straight')).toBe('frame.straight');
    setKind('passport');
    expect(forDoc('frame.straight')).toBe('frame.straight.passport');
    const card = raster(1, 1);
    expect(cardOf({ back: card }, 'back')).toBe(card);
    expect(() => cardOf({ front: card }, 'back')).toThrow('no back card');
    expect(sideOf({ side: 'back' })).toBe('back');
    expect(sideOf({ side: 'front' })).toBe('front');
    expect(sideOf({})).toBe('front');
    expect(sideOf(undefined)).toBe('front');
  });

  it('counts four steps for any document: the second face is added inside the review', () => {
    expect(stepOf('photo')).toEqual([1, 4]);
    expect(stepOf('review')).toEqual([2, 4]);
    expect(stepOf('fields')).toEqual([3, 4]);
    expect(stepOf('summary')).toEqual([4, 4]);
  });

  it('lists the faces that have a card', () => {
    setKind('dni');
    const card = raster(1, 1);
    expect(presentSides({ front: card })).toEqual(['front']);
    expect(presentSides({ back: card })).toEqual(['back']);
    expect(presentSides({ front: card, back: card })).toEqual([
      'front',
      'back',
    ]);
  });

  it('sends the one face there is, and both in one image until the person picks', () => {
    setKind('dni');
    const draft = ensureDraft(() => new Uint8Array(4), new Date(2026, 0, 5));
    syncShare(draft, ['back']);
    expect(draft.share).toEqual({ sides: 'back', combined: false });
    syncShare(draft, ['front', 'back']);
    expect(draft.share).toEqual({ sides: 'both', combined: true });
    draft.share = { sides: 'front', combined: false };
    draft.sharePicked = true;
    syncShare(draft, ['front', 'back']);
    expect(draft.share.sides).toBe('front');
    syncShare(draft, ['front']);
    expect(draft.share.sides).toBe('front');
  });

  it('leaves a passport share alone', () => {
    setKind('passport');
    const draft = ensureDraft(() => new Uint8Array(4), new Date(2026, 0, 5));
    syncShare(draft, ['front']);
    expect(draft.share).toEqual({ sides: 'front', combined: false });
    syncShare(draft, ['front', 'back']);
    expect(draft.share).toEqual({ sides: 'front', combined: false });
    setKind('dni');
  });

  it('the kind survives a restart, so the next passport needs no new choice', () => {
    resetFlow();
    expect(flow.kind).toBe('passport');
  });
});

const page = await makePassportPage();
const table = pasteAt(pasteAt(blank(1900, 2850), page, 50, 50), page, 50, 1400);
const onTable = { x0: 50, x1: 1762 };
const first = found(rect(onTable.x0, 50, onTable.x1, 1255));
const second = found(rect(onTable.x0, 1400, onTable.x1, 2605));
const bare = found(rect(onTable.x0, 1300, onTable.x1, 1380));
