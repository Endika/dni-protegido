import { beforeEach, describe, expect, it } from 'vitest';
import type { Raster } from '../domain/image/pixels';
import { addCustomBox, setCovered, type Box } from '../domain/masking/boxes';
import { templateFor } from '../domain/masking/templates';
import type { OcrEngine, OcrWord } from '../domain/ocr/match';
import {
  abandonReading,
  applyModel,
  confirmFaces,
  readCards,
  readingIsStale,
} from './auto-detect';
import {
  boxesFor,
  ensureDraft,
  flow,
  resetFlow,
  setKind,
  setSideImage,
} from './flow';

const card: Raster = { w: 4, h: 4, data: new Uint8ClampedArray(64) };
const word = (text: string, x: number, y: number): OcrWord => ({
  text,
  bbox: { x, y, w: 0.05, h: 0.03 },
});
const printed = (...items: [string, number, number][]) =>
  items.flatMap(([text, x, y]) =>
    text.split(' ').map((t, i) => word(t, x + i * 0.06, y)),
  );

/** Answers with the words of each side in turn, front first. */
const engine = (front: OcrWord[], back: OcrWord[]) => {
  const queue = [front, back];
  const ocr: OcrEngine & { calls: number } = {
    calls: 0,
    recognize: async () => {
      ocr.calls++;
      return queue.shift() ?? [];
    },
  };
  return ocr;
};

const draftWithCards = () => {
  flow.cards = { front: card, back: card };
  return ensureDraft(() => new Uint8Array(4), new Date(2026, 0, 1));
};

describe('readCards', () => {
  beforeEach(resetFlow);

  it('picks the template the front points to and keeps it grown over the reading', async () => {
    const draft = draftWithCards();
    const ocr = engine(
      printed(['NUM SOPORT', 0.4, 0.7]),
      printed(['DOMICILIO', 0.1, 0.4]),
    );
    await readCards(draft, ocr);
    expect(draft.model).toBe('dni3');
    expect(draft.modelDetected).toBe(true);
    expect(draft.boxes.front.map((b) => b.id)).toEqual(
      templateFor('dni3', 'front').map((b) => b.id),
    );
    expect(draft.boxes.back.map((b) => b.id)).toEqual(
      templateFor('dni3', 'back').map((b) => b.id),
    );
  });

  it('falls back on the back when the front says nothing', async () => {
    const draft = draftWithCards();
    await readCards(
      draft,
      engine(
        [],
        printed(['LUGAR DE NACIMIENTO', 0.3, 0.1], ['DOMICILIO', 0.3, 0.4]),
      ),
    );
    expect(draft.model).toBe('dnie2');
  });

  it('says nothing when the two sides point to different models', async () => {
    const draft = draftWithCards();
    await readCards(
      draft,
      engine(
        printed(['NUM SOPORT', 0.4, 0.7]),
        printed(['LUGAR DE NACIMIENTO', 0.3, 0.1], ['DOMICILIO', 0.3, 0.4]),
      ),
    );
    expect(draft.modelDetected).toBe(false);
    expect(draft.model).toBe('dni4');
  });

  it('leaves the default template when nothing identifies the card', async () => {
    const draft = draftWithCards();
    const before = draft.boxes;
    await readCards(draft, engine(printed(['XQZ', 0.3, 0.1]), []));
    expect(draft.model).toBe('dni4');
    expect(draft.modelDetected).toBe(false);
    expect(draft.boxes.front.map((b) => b.rect)).toEqual(
      before.front.map((b) => b.rect),
    );
  });

  it('leaves the default template when the engine fails', async () => {
    const draft = draftWithCards();
    const failing: OcrEngine = {
      recognize: () => Promise.reject(new Error('offline')),
    };
    await expect(readCards(draft, failing)).resolves.toBeUndefined();
    expect(draft.model).toBe('dni4');
    expect(draft.modelDetected).toBe(false);
  });

  it('reads the sides of the draft when the home picker changed the kind meanwhile', async () => {
    const draft = draftWithCards();
    setKind('passport');
    try {
      const ocr = engine([], []);
      await expect(readCards(draft, ocr)).resolves.toBeUndefined();
      expect(ocr.calls).toBe(2);
      expect(draft.facesUnverified).toBe(true);
    } finally {
      setKind('dni');
    }
  });

  it('never overrides a model the user picked', async () => {
    const draft = draftWithCards();
    draft.modelChosen = true;
    await readCards(draft, engine(printed(['NUM SOPORT', 0.4, 0.7]), []));
    expect(draft.model).toBe('dni4');
  });

  it('keeps the switches the person set when the model found is the current one, and widens the boxes over the reading', async () => {
    const words = printed(['REINO DE ESPAÑA', 0.4, 0.1], ['123456', 0.9, 0.87]);
    const canOf = (boxes: readonly Box[]) => boxes.find((b) => b.id === 'can')!;
    for (const chosen of [false, true]) {
      resetFlow();
      const draft = draftWithCards();
      draft.modelChosen = chosen;
      draft.boxes = {
        ...draft.boxes,
        front: setCovered(draft.boxes.front, ['issueDate'], false),
      };
      await readCards(draft, engine(words, []));
      const front = draft.boxes.front;
      expect(draft.modelDetected, `chosen ${chosen}`).toBe(!chosen);
      expect(front.find((b) => b.id === 'issueDate')!.on).toBe(false);
      expect(canOf(front).rect.w).toBeGreaterThan(
        canOf(boxesFor('dni4').front).rect.w,
      );
    }
  });

  it('reads once, however many screens ask', async () => {
    const draft = draftWithCards();
    const ocr = engine(printed(['NUM SOPORT', 0.4, 0.7]), []);
    await Promise.all([readCards(draft, ocr), readCards(draft, ocr)]);
    expect(ocr.calls).toBe(2);
  });

  it('does nothing without cards', async () => {
    const draft = draftWithCards();
    flow.cards = undefined;
    const ocr = engine([], []);
    expect(readingIsStale(draft)).toBe(false);
    await readCards(draft, ocr);
    expect(ocr.calls).toBe(0);
    expect(draft.facesUnverified).toBe(false);
  });
});

describe('applyModel', () => {
  beforeEach(resetFlow);

  it('swaps the templates and widens them over the words already read', () => {
    const draft = draftWithCards();
    draft.words.front = printed(['123456', 0.9, 0.87]);
    applyModel(draft, 'dni3');
    expect(draft.model).toBe('dni3');
    const can = draft.boxes.front.find((b) => b.id === 'can')!;
    const template = templateFor('dni3', 'front').find((b) => b.id === 'can')!;
    expect(can.rect.w).toBeGreaterThan(template.rect.w);
  });
});

describe('readCards, orientation', () => {
  beforeEach(resetFlow);

  const photo: Raster = {
    w: 400,
    h: 250,
    data: new Uint8ClampedArray(400 * 250 * 4),
  };
  const withPhotos = () => {
    const quad = [
      { x: 10, y: 10 },
      { x: 390, y: 10 },
      { x: 390, y: 240 },
      { x: 10, y: 240 },
    ] as const;
    setSideImage('front', photo, [{ quad, confidence: 0.9 }]);
    setSideImage('back', photo, [{ quad, confidence: 0.9 }]);
    flow.cards = { front: card, back: card };
    return ensureDraft(() => new Uint8Array(4), new Date(2026, 0, 1));
  };

  /** Answers by call number: `answers[n]` for the n-th pass. */
  const script = (answers: OcrWord[][]) => {
    let n = 0;
    const ocr: OcrEngine & { calls: () => number } = {
      calls: () => n,
      recognize: async () => answers[n++] ?? [],
    };
    return ocr;
  };

  it('keeps an upright card after one pass per side', async () => {
    const draft = withPhotos();
    const ocr = script([
      printed(['NUM SOPORT', 0.4, 0.7]),
      printed(['IDESPBAA000431<<<<<<<<<<<<<<<<<<', 0.05, 0.7]),
    ]);
    await readCards(draft, ocr);
    expect(ocr.calls()).toBe(2);
    expect(draft.turned).toEqual([]);
    expect(flow.sides.front!.turns).toBe(0);
  });

  it('turns a front that reads only upside down, and tells the review', async () => {
    const draft = withPhotos();
    const ocr = script([
      [],
      printed(['NUM SOPORT', 0.4, 0.7]),
      printed(['IDESPBAA000431<<<<<<<<<<<<<<<<<<', 0.05, 0.7]),
    ]);
    const before = flow.cards!.front;
    await readCards(draft, ocr);
    expect(draft.turned).toEqual(['front']);
    expect(flow.sides.front!.turns).toBe(2);
    expect(flow.sides.front!.adjusted).toBe(false);
    expect(flow.cards!.front).not.toBe(before);
    expect(draft.model).toBe('dni3');
  });

  it('reads a card held the long way only as it is and upside down, and keeps it as it is when nothing reads', async () => {
    const draft = withPhotos();
    const ocr = script([]);
    await readCards(draft, ocr);
    expect(ocr.calls()).toBe(4);
    expect(draft.turned).toEqual([]);
    expect(flow.sides.front!.turns).toBe(0);
  });

  it('tries the sideways turns too when the corners hold the card upright, at most four passes', async () => {
    const draft = withPhotos();
    for (const side of ['front', 'back'] as const)
      flow.sides[side]!.quad = [
        { x: 100, y: 10 },
        { x: 300, y: 10 },
        { x: 300, y: 240 },
        { x: 100, y: 240 },
      ];
    const ocr = script([]);
    await readCards(draft, ocr);
    expect(ocr.calls()).toBe(8);
  });

  it('reads a side the person turned as it stands and never turns it again', async () => {
    const draft = withPhotos();
    flow.sides.front!.turnedByUser = true;
    const ocr = script([[], printed(['NUM SOPORT', 0.4, 0.7])]);
    await readCards(draft, ocr);
    expect(draft.turned).toEqual([]);
    expect(flow.sides.front!.turns).toBe(0);
  });

  it('keeps the turn that read most confidently when none identified the card', async () => {
    const draft = withPhotos();
    const weak = [{ ...word('MADRID', 0.3, 0.1), confidence: 30 }];
    const better = [{ ...word('MADRID', 0.3, 0.1), confidence: 80 }];
    const ocr = script([weak, better, [], [], [], [], [], []]);
    await readCards(draft, ocr);
    expect(flow.sides.front!.turns).toBe(2);
  });
});

describe('readCards, which face is which', () => {
  beforeEach(resetFlow);

  const front: Raster = {
    w: 400,
    h: 250,
    data: new Uint8ClampedArray(400 * 250 * 4),
  };
  const back: Raster = {
    w: 401,
    h: 250,
    data: new Uint8ClampedArray(401 * 250 * 4),
  };
  const quad = [
    { x: 10, y: 10 },
    { x: 390, y: 10 },
    { x: 390, y: 240 },
    { x: 10, y: 240 },
  ] as const;
  const photos = () => {
    setSideImage('front', front, [{ quad, confidence: 0.9 }]);
    setSideImage('back', back, [{ quad, confidence: 0.9 }]);
    flow.cards = { front: { ...card, w: 1 }, back: { ...card, w: 2 } };
    return ensureDraft(() => new Uint8Array(4), new Date(2026, 0, 1));
  };
  const mrz = printed(['IDESPBAA000431<<<<<<<<<<<<<<<<<<', 0.05, 0.7]);
  const reino = printed(['REINO DE ESPAÑA', 0.4, 0.1]);

  it('swaps two photos given in the wrong order, with their cards and words', async () => {
    const draft = photos();
    await readCards(draft, engine(mrz, reino));
    expect(draft.swapped).toBe(true);
    expect(flow.sides.front!.raster).toBe(back);
    expect(flow.sides.back!.raster).toBe(front);
    expect(flow.cards!.front!.w).toBe(2);
    expect(flow.cards!.back!.w).toBe(1);
    expect(draft.words.front).toEqual(reino);
    expect(draft.words.back).toEqual(mrz);
    expect(draft.model).toBe('dni4');
    expect(draft.facesConfirmed).toBe(false);
    expect(draft.facesContradicted).toBe(false);
    for (const side of ['front', 'back'] as const) {
      const rectOf = (boxes: readonly Box[]) =>
        boxes.find((b) => b.id === 'idesp-window')!.rect;
      expect(rectOf(draft.boxes[side])).toEqual(
        rectOf(templateFor('dni4', side)),
      );
    }
  });

  it("keeps the person's switches when the reading finds another model", async () => {
    const draft = photos();
    draft.boxes = {
      ...draft.boxes,
      front: setCovered(draft.boxes.front, ['signature'], false).map((b) =>
        b.zone === 'birthDate' ? { ...b, on: true } : b,
      ),
    };
    await readCards(draft, engine(printed(['NUM SOPORT', 0.4, 0.7]), []));
    expect(draft.model).toBe('dni3');
    const front = draft.boxes.front;
    expect(front.find((b) => b.zone === 'signature')!.on).toBe(false);
    expect(front.find((b) => b.zone === 'birthDate')!.on).toBe(true);
    expect(front.find((b) => b.zone === 'can')!.on).toBe(true);
  });

  it('moves a zone the person added along with its photo when the reading swaps the photos', async () => {
    const draft = photos();
    draft.boxes = {
      ...draft.boxes,
      front: addCustomBox(draft.boxes.front, {
        x: 0.1,
        y: 0.1,
        w: 0.2,
        h: 0.1,
      }),
    };
    await readCards(draft, engine(mrz, reino));
    expect(draft.swapped).toBe(true);
    expect(draft.boxes.back.map((b) => b.id)).toContain('custom-1');
    expect(draft.boxes.front.map((b) => b.id)).not.toContain('custom-1');
  });

  it('moves it too when the person swaps the photos', () => {
    const draft = photos();
    draft.boxes = {
      ...draft.boxes,
      back: addCustomBox(draft.boxes.back, { x: 0.1, y: 0.1, w: 0.2, h: 0.1 }),
    };
    draft.turned = ['front'];
    draft.unread = ['back'];
    confirmFaces(draft, true);
    expect(draft.boxes.front.map((b) => b.id)).toContain('custom-1');
    expect(draft.boxes.back.map((b) => b.id)).not.toContain('custom-1');
    expect(draft.turned).toEqual(['back']);
    expect(draft.unread).toEqual(['front']);
    flow.cards = undefined;
    confirmFaces(draft, true);
    expect(flow.sides.front!.raster).toBe(front);
  });

  it('takes the template boxes a person moved along with their photo when the same model is read after a swap', async () => {
    for (const key of ['x', 'y', 'w', 'h'] as const) {
      resetFlow();
      const draft = photos();
      const window = draft.boxes.front.find((b) => b.id === 'idesp-window')!;
      const dragged = { ...window.rect, [key]: window.rect[key] + 0.01 };
      draft.boxes = {
        ...draft.boxes,
        front: draft.boxes.front.map((b) =>
          b.id === 'idesp-window' ? { ...b, rect: dragged } : b,
        ),
      };
      await readCards(draft, engine(mrz, reino));
      expect(draft.swapped).toBe(true);
      expect(draft.model).toBe('dni4');
      const moved = draft.boxes.back.find((b) => b.id === 'idesp-window')!;
      expect(moved.rect, key).toEqual(dragged);
    }
  });

  it('replaces the old template geometry when the model changes, and keeps the switches and added zones', () => {
    const draft = photos();
    const dragged = { x: 0.5, y: 0.5, w: 0.1, h: 0.1 };
    draft.boxes = {
      ...draft.boxes,
      front: addCustomBox(
        draft.boxes.front.map((b) =>
          b.id === 'can' ? { ...b, rect: dragged } : b,
        ),
        { x: 0.1, y: 0.1, w: 0.2, h: 0.1 },
      ),
    };
    draft.selected = 'custom-1';
    applyModel(draft, 'dni3', { front: 'front', back: 'back' });
    const front = draft.boxes.front;
    expect(front.find((b) => b.id === 'can')!.rect).toEqual(
      templateFor('dni3', 'front').find((b) => b.id === 'can')!.rect,
    );
    expect(front.map((b) => b.id)).toContain('custom-1');
    expect(draft.selected).toBe('custom-1');
  });

  it('covers a zone when any of its boxes was covered, and forgets a selection that no longer exists', () => {
    for (const off of ['issueDate', 'issueDate-ghost']) {
      resetFlow();
      const draft = photos();
      draft.boxes = {
        ...draft.boxes,
        front: setCovered(draft.boxes.front, [off], false),
      };
      draft.selected = 'issueDate-ghost';
      applyModel(draft, 'dni3', { front: 'front', back: 'back' });
      const issued = draft.boxes.front.find((b) => b.id === 'issueDate')!;
      expect(issued.on, off).toBe(true);
      expect(draft.selected, off).toBeUndefined();
    }
  });

  it('resets only the side whose photo was replaced, and forgets what both photos showed when both are', async () => {
    const draft = photos();
    await readCards(draft, engine(reino, mrz));
    draft.boxes = {
      front: setCovered(draft.boxes.front, ['signature'], false),
      back: addCustomBox(draft.boxes.back, { x: 0.1, y: 0.1, w: 0.2, h: 0.1 }),
    };
    setSideImage('back', { ...back, w: 999 }, [
      { quad: flow.sides.back!.quad, confidence: 0.9 },
    ]);
    flow.cards = { front: card, back: card };
    await readCards(draft, engine(reino, mrz));
    expect(draft.boxes.front.find((b) => b.id === 'signature')!.on).toBe(false);
    expect(draft.boxes.back.map((b) => b.id)).not.toContain('custom-1');
    {
      resetFlow();
      const draft = photos();
      await readCards(draft, engine(mrz, reino));
      Object.assign(draft, {
        unread: ['front'],
        turned: ['back'],
        modelDetected: true,
        facesUnverified: true,
        facesConfirmed: true,
        facesContradicted: true,
        readingSlow: true,
        faces: { front: 'back', back: 'back' },
      });
      setSideImage('front', { ...front, w: 402 }, [{ quad, confidence: 0.9 }]);
      setSideImage('back', { ...back, w: 403 }, [{ quad, confidence: 0.9 }]);
      flow.cards = { front: card, back: card };
      void readCards(draft, held(reino, mrz).ocr);
      expect(draft).toMatchObject({
        words: {},
        faces: { front: 'front', back: 'back' },
        unread: [],
        turned: [],
        swapped: false,
        modelDetected: false,
        facesUnverified: false,
        facesConfirmed: false,
        facesContradicted: false,
        readingSlow: false,
        readingPending: true,
      });
      expect(draft.boxes).toEqual(boxesFor(draft.model));
    }
  });

  it('leaves photos in order alone', async () => {
    const draft = photos();
    await readCards(draft, engine(reino, mrz));
    expect(draft.swapped).toBe(false);
    expect(flow.sides.front!.raster).toBe(front);
    expect(draft.faces).toEqual({ front: 'front', back: 'back' });
  });

  it('puts an unread photo on the face the other slot does not show', async () => {
    const draft = photos();
    await readCards(draft, engine(mrz, []));
    expect(draft.swapped).toBe(true);
    expect(flow.sides.front!.raster).toBe(back);
    expect(flow.sides.back!.raster).toBe(front);
    expect(draft.faces).toEqual({ front: 'front', back: 'back' });
    expect(draft.boxes.front.map((b) => b.id)).not.toContain('mrz');
    expect(draft.boxes.back.map((b) => b.id)).toContain('mrz');
    expect(draft.unread).toEqual(['front']);
  });

  it('keeps an unread photo on its own face when the other slot shows the other face', async () => {
    const draft = photos();
    await readCards(draft, engine(reino, []));
    expect(draft.swapped).toBe(false);
    expect(draft.faces).toEqual({ front: 'front', back: 'back' });
    expect(draft.unread).toEqual(['back']);
  });

  it('gives both slots the face they show when both show the same one', async () => {
    const draft = photos();
    await readCards(draft, engine(mrz, mrz));
    expect(draft.swapped).toBe(false);
    expect(draft.faces).toEqual({ front: 'back', back: 'back' });
    expect(draft.boxes.front.map((b) => b.id)).toContain('mrz');
  });

  it('swaps photos in the wrong order under a model the person chose, and keeps that model', async () => {
    const draft = photos();
    draft.modelChosen = true;
    applyModel(draft, 'dni3');
    await readCards(draft, engine(mrz, reino));
    expect(draft.swapped).toBe(true);
    expect(draft.model).toBe('dni3');
    expect(draft.boxes.front.map((b) => b.id)).toEqual(
      templateFor('dni3', 'front').map((b) => b.id),
    );
    expect(draft.boxes.back.map((b) => b.id)).toContain('mrz');
  });

  it('gives a slot the boxes of its face under a chosen model when only that slot is wrong', async () => {
    const draft = photos();
    draft.modelChosen = true;
    await readCards(draft, engine(mrz, mrz));
    expect(draft.model).toBe('dni4');
    expect(draft.boxes.front.map((b) => b.id)).toEqual(
      templateFor('dni4', 'back').map((b) => b.id),
    );
  });

  /** Answers like `engine` (or fails), but only once `open` is called. */
  const held = (front: OcrWord[], back: OcrWord[], fails = false) => {
    let open: () => void = () => {};
    const gate = new Promise<void>((resolve) => (open = resolve));
    const inner = engine(front, back);
    const ocr: OcrEngine = {
      recognize: async (r) => {
        await gate;
        if (fails) throw new Error('offline');
        return inner.recognize(r);
      },
    };
    return { ocr, open: () => open() };
  };

  it('changes nothing once the reading was abandoned, and reads again on retry; a newer reading outlives it, and its failure says nothing', async () => {
    const draft = photos();
    const slow = held(mrz, reino);
    const first = readCards(draft, slow.ocr);
    abandonReading(draft, true);
    slow.open();
    await first;
    expect(draft.swapped).toBe(false);
    expect(draft.words).toEqual({});
    expect(draft.readingPending).toBe(true);
    await readCards(draft, engine(reino, mrz));
    expect(draft.readingPending).toBe(false);
    expect(draft.words.front).toEqual(reino);
    {
      resetFlow();
      const draft = photos();
      const slow = held(mrz, reino);
      const first = readCards(draft, slow.ocr);
      abandonReading(draft, true);
      await readCards(draft, engine(reino, mrz));
      slow.open();
      await first;
      expect(draft.swapped).toBe(false);
      expect(draft.words.front).toEqual(reino);
    }
    {
      resetFlow();
      const draft = photos();
      const slow = held([], [], true);
      const reading = readCards(draft, slow.ocr);
      abandonReading(draft, false);
      slow.open();
      await reading;
      expect(draft.facesUnverified).toBe(false);
    }
  });

  it('starts that side over when its photo is retaken after an abandoned reading', async () => {
    const draft = photos();
    const slow = held(mrz, reino);
    const first = readCards(draft, slow.ocr);
    draft.boxes = {
      front: addCustomBox(draft.boxes.front, {
        x: 0.1,
        y: 0.1,
        w: 0.2,
        h: 0.1,
      }),
      back: addCustomBox(draft.boxes.back, { x: 0.1, y: 0.1, w: 0.2, h: 0.1 }),
    };
    abandonReading(draft, true);
    slow.open();
    await first;
    expect(draft.reading).toBeUndefined();
    setSideImage('back', { ...back, w: 999 }, [
      { quad: flow.sides.back!.quad, confidence: 0.9 },
    ]);
    flow.cards = { front: card, back: card };
    await readCards(draft, engine(reino, mrz));
    expect(draft.boxes.front.map((b) => b.id)).toContain('custom-1');
    expect(draft.boxes.back.map((b) => b.id)).not.toContain('custom-1');
  });

  it('stops waiting without retry: the person decides and nothing changes later', async () => {
    const draft = photos();
    const slow = held(mrz, reino);
    const first = readCards(draft, slow.ocr);
    abandonReading(draft, false);
    expect(draft.readingPending).toBe(false);
    slow.open();
    await first;
    expect(draft.swapped).toBe(false);
    expect(draft.readingPending).toBe(false);
  });

  it('reads again when the corners change, and forgets the old reading', async () => {
    const draft = photos();
    await readCards(draft, engine(mrz, reino));
    expect(draft.swapped).toBe(true);
    flow.sides.front!.quad = [
      { x: 20, y: 10 },
      { x: 390, y: 10 },
      { x: 390, y: 240 },
      { x: 20, y: 240 },
    ];
    const again = engine(reino, mrz);
    await readCards(draft, again);
    expect(again.calls).toBe(2);
    expect(draft.swapped).toBe(false);
    expect(draft.words.front).toEqual(reino);
  });

  it('drops a reading whose photos, corners or straightened cards changed while it ran, and says it is out of date', async () => {
    const draft = photos();
    const slow = held(reino, mrz);
    const first = readCards(draft, slow.ocr);
    flow.sides.front!.quad = [
      { x: 20, y: 10 },
      { x: 390, y: 10 },
      { x: 390, y: 240 },
      { x: 20, y: 240 },
    ];
    expect(readingIsStale(draft)).toBe(true);
    slow.open();
    await first;
    expect(draft.words).toEqual({});
    expect(draft.modelDetected).toBe(false);
    expect(readingIsStale(draft)).toBe(true);
    {
      resetFlow();
      const draft = photos();
      const slow = held(reino, mrz);
      const reading = readCards(draft, slow.ocr);
      flow.cards = { front: card, back: card };
      slow.open();
      await reading;
      expect(draft.words).toEqual({});
    }
  });

  it("keeps the person's zones when the corners move on the same photos, and starts over for other photos", async () => {
    const draft = photos();
    await readCards(draft, engine(reino, mrz));
    const edited = setCovered(draft.boxes.front, ['signature'], false);
    draft.boxes = { ...draft.boxes, front: edited };
    flow.sides.front!.quad = [
      { x: 20, y: 10 },
      { x: 390, y: 10 },
      { x: 390, y: 240 },
      { x: 20, y: 240 },
    ];
    await readCards(draft, engine(reino, mrz));
    expect(draft.boxes.front.find((b) => b.id === 'signature')!.on).toBe(false);
    expect(draft.words.front).toEqual(reino);
    expect(draft.readingPending).toBe(false);
    setSideImage('front', { ...front, w: 401 }, [
      { quad: flow.sides.front!.quad, confidence: 0.9 },
    ]);
    flow.cards = { front: card, back: card };
    await readCards(draft, engine(reino, mrz));
    expect(draft.boxes.front.find((b) => b.id === 'signature')!.on).toBe(true);
  });

  it('does not read again when nothing changed', async () => {
    const draft = photos();
    await readCards(draft, engine(reino, mrz));
    const again = engine(reino, mrz);
    await readCards(draft, again);
    expect(again.calls).toBe(0);
  });

  it('leaves the faces unverified when the reading fails', async () => {
    const draft = photos();
    await readCards(draft, {
      recognize: () => Promise.reject(new Error('offline')),
    });
    expect(draft.facesUnverified).toBe(true);
  });

  it('leaves the faces unverified when neither photo is recognised', async () => {
    const draft = photos();
    await readCards(draft, engine([], []));
    expect(draft.facesUnverified).toBe(true);
    expect(draft.unread).toEqual(['front', 'back']);
  });

  it('calls a side read when it shows plenty of text, even without a known label', async () => {
    const draft = photos();
    const text = printed(['CALLE MAYOR NUMERO OCHO', 0.3, 0.2]);
    await readCards(draft, engine(reino, text));
    expect(draft.unread).toEqual([]);
    expect(draft.facesUnverified).toBe(false);
  });

  it('swaps the photos when the person says so, keeps the model and drops a reading still running', async () => {
    const draft = photos();
    draft.modelChosen = true;
    applyModel(draft, 'dni3');
    const slow = held(reino, mrz);
    const reading = readCards(draft, slow.ocr);
    confirmFaces(draft, true);
    expect(flow.sides.front!.raster).toBe(back);
    expect(draft.facesConfirmed).toBe(true);
    expect(draft.readingPending).toBe(false);
    expect(draft.swapped).toBe(false);
    slow.open();
    await reading;
    expect(flow.sides.front!.raster).toBe(back);
    expect(draft.model).toBe('dni3');
    expect(draft.boxes.front.map((b) => b.id)).toEqual(
      templateFor('dni3', 'front').map((b) => b.id),
    );
  });

  it('lets a reading still running put the faces right after a plain confirmation, and asks again', async () => {
    const draft = photos();
    const slow = held(mrz, reino);
    const reading = readCards(draft, slow.ocr);
    confirmFaces(draft, false);
    expect(draft.readingPending).toBe(true);
    slow.open();
    await reading;
    expect(draft.swapped).toBe(true);
    expect(flow.sides.front!.raster).toBe(back);
    expect(draft.facesConfirmed).toBe(false);
    expect(draft.facesContradicted).toBe(true);
    confirmFaces(draft, false);
    expect(draft.facesContradicted).toBe(false);
  });

  it('is no longer pending once the reading ends, whether it worked or not', async () => {
    const draft = photos();
    expect(draft.readingPending).toBe(true);
    await readCards(draft, {
      recognize: () => Promise.reject(new Error('offline')),
    });
    expect(draft.readingPending).toBe(false);
    expect(draft.modelDetected).toBe(false);
  });
});

describe('readCards for a passport', () => {
  const mrzWords = (): OcrWord[] => [
    {
      text: 'P<ESPESPANOLA<ESPANOLA<<CARMEN<<<<<<<<<<<<<<<',
      bbox: { x: 0.03, y: 0.78, w: 0.93, h: 0.045 },
      confidence: 90,
    },
    {
      text: 'ZAB0002549ESP8001014F2501017A9999999900<<<44',
      bbox: { x: 0.03, y: 0.86, w: 0.93, h: 0.045 },
      confidence: 90,
    },
  ];
  const draftOfPassport = () => {
    flow.kind = 'passport';
    flow.cards = { front: card };
    return ensureDraft(() => new Uint8Array(4), new Date(2026, 0, 1));
  };

  beforeEach(() => {
    resetFlow();
    flow.kind = 'dni';
  });

  it('starts on the passport template, chosen by the person, with no back', () => {
    const draft = draftOfPassport();
    expect(draft.model).toBe('passport');
    expect(draft.modelChosen).toBe(true);
    expect(draft.boxes.back).toEqual([]);
    expect(draft.share).toEqual({ sides: 'front', combined: false });
  });

  it('reads the data page only, widens the MRZ box over what it reads and asks no face question', async () => {
    const draft = draftOfPassport();
    const ocr = engine(mrzWords(), printed(['NUM SOPORT', 0.4, 0.7]));
    await readCards(draft, ocr);
    expect(ocr.calls).toBe(1);
    expect(draft.model).toBe('passport');
    expect(draft.unread).toEqual([]);
    expect(draft.facesUnverified).toBe(false);
    expect(draft.swapped).toBe(false);
    const mrz = draft.boxes.front.find((b) => b.zone === 'mrz')!;
    expect(mrz.rect.y).toBeLessThanOrEqual(0.78 - 0.02 + 1e-9);
    expect(mrz.rect.y + mrz.rect.h).toBeGreaterThanOrEqual(0.905 + 0.02 - 1e-9);
  });

  it('flags a page whose text could not be read, the same way as a DNI side', async () => {
    const draft = draftOfPassport();
    await readCards(draft, engine([], []));
    expect(draft.unread).toEqual(['front']);
  });

  it('keeps the default covered zones when the reading fails', async () => {
    const draft = draftOfPassport();
    await readCards(draft, {
      recognize: async () => {
        throw new Error('no engine');
      },
    });
    expect(draft.boxes.front.filter((b) => b.on).map((b) => b.zone)).toContain(
      'mrz',
    );
  });
});

describe('readCards with one photo', () => {
  beforeEach(() => {
    resetFlow();
    setKind('dni');
  });

  const photo: Raster = {
    w: 400,
    h: 250,
    data: new Uint8ClampedArray(400 * 250 * 4),
  };
  const quad = [
    { x: 10, y: 10 },
    { x: 390, y: 10 },
    { x: 390, y: 240 },
    { x: 10, y: 240 },
  ] as const;
  const mrz = printed(['IDESPBAA000431<<<<<<<<<<<<<<<<<<', 0.05, 0.7]);
  const reino = printed(['REINO DE ESPAÑA', 0.4, 0.1]);
  const alone = () => {
    setSideImage('front', photo, [{ quad, confidence: 0.9 }]);
    flow.cards = { front: { ...card, w: 1 } };
    return ensureDraft(() => new Uint8Array(4), new Date(2026, 0, 1));
  };

  it('keeps a lone front in its slot with no face check', async () => {
    const draft = alone();
    await readCards(draft, engine(reino, []));
    expect(flow.cards).toEqual({ front: expect.objectContaining({ w: 1 }) });
    expect(draft.facesUnverified).toBe(false);
    expect(draft.unread).toEqual([]);
    expect(draft.model).toBe('dni4');
  });

  it('moves a lone back to the back slot, with the back template covering its zones, and a lone front from the back slot to the front one', async () => {
    const draft = alone();
    await readCards(draft, engine(mrz, []));
    expect(Object.keys(flow.cards!)).toEqual(['back']);
    expect(flow.sides.front).toBeUndefined();
    expect(flow.sides.back!.raster).toBe(photo);
    expect(draft.facesUnverified).toBe(false);
    expect(draft.unread).toEqual([]);
    const mrzBox = draft.boxes.back.find((b) => b.zone === 'mrz')!;
    expect(mrzBox.on).toBe(true);
    {
      resetFlow();
      for (const [words, slot] of [
        [reino, 'front'],
        [mrz, 'back'],
      ] as const) {
        resetFlow();
        setSideImage('back', photo, [{ quad, confidence: 0.9 }]);
        flow.cards = { back: { ...card, w: 1 } };
        const draft = ensureDraft(
          () => new Uint8Array(4),
          new Date(2026, 0, 1),
        );
        await readCards(draft, engine(words, []));
        expect(Object.keys(flow.cards), slot).toEqual([slot]);
        expect(Object.keys(flow.sides), slot).toEqual([slot]);
        expect(draft.words, slot).toEqual({ [slot]: words });
      }
    }
  });

  it('asks about the face of a lone photo nobody can read, and the answer moves it', async () => {
    const draft = alone();
    await readCards(draft, engine([], []));
    expect(draft.facesUnverified).toBe(true);
    confirmFaces(draft, true);
    expect(Object.keys(flow.cards!)).toEqual(['back']);
    expect(draft.facesConfirmed).toBe(true);
  });

  it('keeps what the person did to a lone back when a front is added', async () => {
    const draft = alone();
    await readCards(draft, engine(mrz, []));
    draft.boxes = {
      ...draft.boxes,
      back: addCustomBox(draft.boxes.back, { x: 0.1, y: 0.1, w: 0.2, h: 0.1 }),
    };
    const kept = flow.cards!.back!;
    const front: Raster = { ...photo, w: 401 };
    setSideImage('front', front, [{ quad, confidence: 0.9 }]);
    flow.cards = { front: { ...card, w: 1 }, back: kept };
    await readCards(draft, engine(reino, mrz));
    expect(Object.keys(flow.cards)).toEqual(['front', 'back']);
    expect(draft.boxes.back.map((b) => b.id)).toContain('custom-1');
    expect(draft.facesUnverified).toBe(false);
  });
});
