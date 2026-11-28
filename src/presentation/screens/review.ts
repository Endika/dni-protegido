import { hasMrzBand } from '../../domain/geometry/data-page';
import { needsCheck } from '../../domain/geometry/framing';
import type { Raster } from '../../domain/image/pixels';
import {
  addCustomBox,
  moveBox,
  resizeBox,
  setCovered,
  type Box,
  type Rect,
} from '../../domain/masking/boxes';
import {
  primaryButton,
  secondaryButton,
  stepHeader,
  toggleBwColor,
  zoneTag,
} from '../components';
import { ICONS, el, icon } from '../components/dom';
import { frameScheduler, previewStage, segmented } from '../components/preview';
import type { AppDeps } from '../deps';
import {
  abandonReading,
  applyModel,
  confirmFaces,
  readCards,
  readingIsStale,
} from '../auto-detect';
import {
  cardOf,
  ensureDraft,
  flow,
  forDoc,
  otherSide,
  presentSides,
  stepOf,
  syncShare,
  turnStraightened,
  type Side,
} from '../flow';
import { t, type MessageKey } from '../i18n';
import { navigate, router } from '../router';
import { zoneGroups } from '../utils/zones';
import { homeScreen } from './home';

/** How long Continue waits for the reading before asking for the model. */
const READING_PATIENCE_MS = 90_000;
/** Turns tapped closer together than this are read once. */
const REREAD_DEBOUNCE_MS = 600;
const NEW_BOX: Rect = { x: 0.3, y: 0.4, w: 0.3, h: 0.14 };
const MIN_SIZE = 0.04;
const KEY_STEP = 0.01;
const ARROWS: Record<string, readonly [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

const riskLine = (text: string) => {
  const line = el('p', 'risk-line', text);
  line.prepend(icon(ICONS.info));
  return line;
};

const area = (b: Box) => b.rect.w * b.rect.h;
const inside = (b: Box, x: number, y: number) =>
  x >= b.rect.x &&
  x <= b.rect.x + b.rect.w &&
  y >= b.rect.y &&
  y <= b.rect.y + b.rect.h;

export function reviewScreen(deps: AppDeps) {
  const cards = flow.cards;
  if (!cards) return homeScreen();
  const draft = ensureDraft(deps.protect.rand, new Date());
  const screen = el('div', 'screen review');
  const present = () => presentSides(cards);
  /** One photo, one face: the other one can still be added. */
  const single = () => draft.kind !== 'passport' && present().length === 1;
  const keepSideShown = () => {
    if (!cards[draft.side]) draft.side = present()[0] ?? 'front';
  };
  keepSideShown();

  const boxes = () => draft.boxes[draft.side];
  const setBoxes = (next: readonly Box[]) => {
    draft.boxes = { ...draft.boxes, [draft.side]: next };
  };
  const replaceBox = (next: Box) =>
    setBoxes(boxes().map((b) => (b.id === next.id ? next : b)));
  const selectedBox = () => boxes().find((b) => b.id === draft.selected);

  const sideSwitch = el('div', 'switch-row');
  const { stage, canvas } = previewStage(t('review.preview'), draft.kind);
  const edit = el('div', 'box-edit');
  edit.tabIndex = 0;
  edit.setAttribute('role', 'group');
  edit.setAttribute('aria-label', t('review.box.move'));
  const grip = el('button', 'box-grip');
  grip.type = 'button';
  grip.setAttribute('aria-label', t('review.box.resize'));
  edit.append(grip);
  stage.append(edit);
  const frame = el('div', 'card preview-card');
  frame.append(stage);
  const bw = el('div');
  const tags = el('div', 'tags');
  tags.setAttribute('role', 'group');
  tags.setAttribute('aria-label', t('review.zones.label'));
  const boxHint = el('p', 'status');
  const modelSwitch = el('div', 'switch-row');
  const modelDetails = el('details', 'card fold model-details');
  modelDetails.append(el('summary', '', t('review.model.change')), modelSwitch);
  const ocrStatus = el('p', 'status');
  ocrStatus.setAttribute('role', 'status');

  const draw = () =>
    deps.preview.draw(canvas, cardOf(cards, draft.side), {
      mode: draft.mode,
      boxes: boxes(),
      showOff: true,
    });
  const schedule = frameScheduler(draw);

  const place = () => {
    const box = selectedBox();
    edit.hidden = !box;
    boxHint.textContent = box ? t('review.box.hint') : '';
    if (!box) return;
    const { x, y, w, h } = box.rect;
    edit.style.setProperty('left', `${x * 100}%`);
    edit.style.setProperty('top', `${y * 100}%`);
    edit.style.setProperty('width', `${w * 100}%`);
    edit.style.setProperty('height', `${h * 100}%`);
  };

  const renderTags = () => {
    const list: HTMLElement[] = zoneGroups(boxes()).map((g) =>
      zoneTag(
        {
          label:
            g.key === 'custom'
              ? t('zone.custom', { n: g.n ?? 1 })
              : t(`zone.${g.key}`),
          covered: g.covered,
        },
        (covered) => {
          setBoxes(setCovered(boxes(), g.ids, covered));
          if (g.key === 'custom')
            draft.selected = covered ? g.ids[0] : undefined;
          refresh();
        },
      ),
    );
    const add = el('button', 'zone-tag zone-add');
    add.type = 'button';
    add.append(icon(ICONS.plus), t('review.add'));
    add.addEventListener('click', () => {
      const next = addCustomBox(boxes(), NEW_BOX);
      setBoxes(next);
      draft.selected = next[next.length - 1]!.id;
      refresh();
      edit.focus();
    });
    tags.replaceChildren(...list, add);
  };

  const passport = draft.kind === 'passport';

  const renderSwitches = () => {
    sideSwitch.hidden = passport || single();
    sideSwitch.replaceChildren(
      ...(passport || single()
        ? []
        : [
            segmented<Side>(
              t('review.side.label'),
              [
                ['front', t('review.side.front')],
                ['back', t('review.side.back')],
              ],
              draft.side,
              (side) => {
                draft.side = side;
                draft.selected = undefined;
                refresh();
              },
            ),
          ]),
    );
    if (passport) {
      modelSwitch.replaceChildren(
        el('p', 'field-label', t('review.doc.passport')),
        el('p', 'status', t('review.passport.note')),
      );
    } else
      modelSwitch.replaceChildren(
        el('p', 'field-label', t('review.model.label')),
        segmented(
          t('review.model.label'),
          [
            ['dni4', t('review.model.dni4')],
            ['dni3', t('review.model.dni3')],
            ['dnie2', t('review.model.dnie2')],
          ],
          draft.model,
          (model) => {
            draft.modelChosen = true;
            draft.modelDetected = false;
            applyModel(draft, model, { front: 'front', back: 'back' });
            draft.selected = undefined;
            if (!draft.readingPending) ocrStatus.textContent = '';
            refresh();
          },
        ),
        el(
          'p',
          'status',
          t(
            draft.modelDetected && doubtful().length === 0
              ? 'review.model.auto'
              : 'review.model.hint',
          ),
        ),
      );
    bw.replaceChildren(
      toggleBwColor(draft.mode, (mode) => {
        draft.mode = mode;
        renderSwitches();
        schedule();
      }),
    );
  };

  /** The reading put the faces right, or the person checked them. */
  const facesKnown = () =>
    (passport && (!draft.readingPending || draft.readingSlow)) ||
    (!passport && draft.facesConfirmed) ||
    (!draft.readingPending &&
      !draft.facesUnverified &&
      !draft.facesContradicted);
  /** The reading cannot say which photo is which (yet): the person has to look. */
  const facesInQuestion = () =>
    !passport &&
    (draft.facesConfirmed ||
      draft.facesContradicted ||
      draft.facesUnverified ||
      (draft.readingPending && draft.readingSlow));

  /**
   * Nothing is exported while the reading may still swap or turn the photos and
   * nobody has checked the faces, nor on a guessed model: then a choice is required.
   */
  function gate() {
    const known = draft.modelChosen || draft.modelDetected;
    next.disabled =
      waiting ||
      !facesKnown() ||
      !known ||
      readingIsStale(draft) ||
      rereadQueued;
    const asking = !draft.readingPending || draft.readingSlow;
    const unknown = !known && asking;
    chooseNote.textContent = unknown ? t('review.model.choose') : '';
    modelDetails.classList.toggle('needs-choice', unknown);
    if (unknown) modelDetails.open = true;
  }

  const facePanel = el('section', 'faces-check');
  facePanel.setAttribute('aria-labelledby', 'faces-check-title');
  const faceThumb = (
    side: Side,
    caption: MessageKey = `review.faces.${side}`,
  ) => {
    const figure = el('figure', 'face-thumb');
    const thumb = el('canvas');
    thumb.width = 214;
    thumb.height = 135;
    deps.preview.thumb(thumb, cardOf(cards, side));
    thumb.setAttribute('role', 'img');
    thumb.setAttribute('aria-label', t(caption));
    figure.append(thumb, el('figcaption', '', t(caption)));
    return figure;
  };
  const faceTitle = (
    reversed: MessageKey,
    intro: MessageKey,
    done: MessageKey,
  ) => {
    const title = el(
      'p',
      'faces-title',
      t(
        draft.facesConfirmed
          ? done
          : draft.facesContradicted
            ? reversed
            : intro,
      ),
    );
    if (draft.facesConfirmed) title.setAttribute('role', 'status');
    else if (draft.facesContradicted) title.setAttribute('role', 'alert');
    title.id = 'faces-check-title';
    return title;
  };
  /** The only photo has a face the reading cannot tell: the person says which. */
  const renderSingleFace = () => {
    const slot = present()[0]!;
    const title = faceTitle(
      'review.faces.single.reversed',
      'review.faces.single.intro',
      'review.faces.single.done',
    );
    const choose = (face: Side) =>
      secondaryButton(t(`review.faces.single.${face}`), () => {
        confirmFaces(draft, face !== slot);
        draft.selected = undefined;
        refresh();
        facePanel.querySelector('button')?.focus();
      });
    const thumbs = el('div', 'face-thumbs');
    thumbs.append(faceThumb(slot, 'review.faces.single.photo'));
    facePanel.replaceChildren(title, thumbs, choose('front'), choose('back'));
  };
  const renderFaces = () => {
    facePanel.hidden = !facesInQuestion();
    if (facePanel.hidden) return facePanel.replaceChildren();
    if (single()) return renderSingleFace();
    const title = faceTitle(
      'review.faces.reversed',
      'review.faces.intro',
      'review.faces.done',
    );
    const ok = secondaryButton(t('review.faces.ok'), () => {
      confirmFaces(draft, false);
      refresh();
    });
    const swap = secondaryButton(t('review.faces.swap'), () => {
      confirmFaces(draft, true);
      draft.selected = undefined;
      refresh();
      ok.focus();
    });
    facePanel.replaceChildren(
      title,
      el('div', 'face-thumbs'),
      ...(draft.facesConfirmed ? [swap] : [ok, swap]),
    );
    facePanel
      .querySelector('.face-thumbs')!
      .append(faceThumb('front'), faceThumb('back'));
  };

  /** The person turned a side here: a page without its MRZ stays in doubt while it is read again. */
  let turnedHere = false;
  const bands = new WeakMap<Raster, boolean>();
  /** A framed passport page with no MRZ where the data page has it is some other sheet (an A4 page, a facing page), whatever it reads. */
  const lacksMrz = () => {
    const page = cardOf(cards, 'front');
    let has = bands.get(page);
    if (has === undefined) bands.set(page, (has = hasMrzBand(page)));
    return !has;
  };

  /** Sides whose boxes may not sit on the card: corners nobody found or checked, or no card text read. */
  function doubtful(): { side: Side; reason: 'corners' | 'text' }[] {
    const list: { side: Side; reason: 'corners' | 'text' }[] = [];
    for (const side of present()) {
      const state = flow.sides[side];
      if (state && needsCheck(state.framing) && !state.placed)
        list.push({ side, reason: 'corners' });
      else if (
        passport &&
        (!draft.readingPending || draft.readingSlow || turnedHere) &&
        lacksMrz()
      )
        list.push({ side, reason: 'corners' });
      else if (!draft.readingPending && draft.unread.includes(side))
        list.push({ side, reason: 'text' });
    }
    return list;
  }

  const adjustKey = (side: Side): MessageKey =>
    passport ? 'review.adjust.passport' : `review.adjust.${side}`;
  const doubtKey = (side: Side): MessageKey =>
    passport ? 'review.doubt.passport' : `review.doubt.${side}`;
  const unreadKey = (side: Side): MessageKey =>
    passport ? 'review.unread.passport' : `review.unread.${side}`;

  const doubts = el('div', 'risk');
  doubts.setAttribute('role', 'alert');
  let shownDoubts = '';
  const adjust = primaryButton('', () => {
    const first = doubtful()[0];
    if (first) navigate('frame', { side: first.side });
  });
  /** A side in doubt makes adjusting the corners the default; going on as it is takes a separate, explicit tap. */
  const renderDoubts = () => {
    const list = doubtful();
    const key = JSON.stringify(list);
    adjust.hidden = list.length === 0;
    next.className = list.length ? 'btn btn-secondary' : 'btn btn-primary';
    next.textContent = t(
      waiting
        ? 'review.continue.waiting'
        : list.length
          ? 'review.continue.anyway'
          : single()
            ? 'review.continue.single'
            : 'frame.continue',
    );
    if (list.length) adjust.textContent = t(adjustKey(list[0]!.side));
    doubts.hidden = list.length === 0;
    if (key === shownDoubts) return;
    shownDoubts = key;
    doubts.replaceChildren(
      ...list.map(({ side, reason }) =>
        riskLine(t(reason === 'corners' ? doubtKey(side) : unreadKey(side))),
      ),
    );
  };

  function refresh() {
    keepSideShown();
    gate();
    renderAddSide();
    renderFaces();
    renderDoubts();
    renderSwitches();
    renderTags();
    place();
    schedule();
  }

  const toNormalized = (event: PointerEvent) => {
    const r = stage.getBoundingClientRect();
    return {
      x: (event.clientX - r.left) / r.width,
      y: (event.clientY - r.top) / r.height,
      w: r.width,
      h: r.height,
    };
  };

  canvas.addEventListener('pointerdown', (event) => {
    const p = toNormalized(event);
    const hit = boxes()
      .filter((b) => b.on && inside(b, p.x, p.y))
      .sort((a, b) => area(a) - area(b))[0];
    draft.selected = hit?.id;
    place();
  });

  const drag = (
    target: HTMLElement,
    apply: (box: Box, dx: number, dy: number) => Box,
  ) => {
    let last: { x: number; y: number } | undefined;
    target.addEventListener('pointerdown', (event) => {
      target.setPointerCapture(event.pointerId);
      last = { x: event.clientX, y: event.clientY };
      event.preventDefault();
      event.stopPropagation();
    });
    target.addEventListener('pointermove', (event) => {
      const box = selectedBox();
      if (!last || !box) return;
      const r = stage.getBoundingClientRect();
      const dx = (event.clientX - last.x) / r.width;
      const dy = (event.clientY - last.y) / r.height;
      last = { x: event.clientX, y: event.clientY };
      replaceBox(apply(box, dx, dy));
      place();
      schedule();
    });
    const end = () => {
      last = undefined;
    };
    target.addEventListener('pointerup', end);
    target.addEventListener('pointercancel', end);
  };

  const grow = (b: Box, dx: number, dy: number): Box =>
    resizeBox(b, {
      ...b.rect,
      w: Math.max(MIN_SIZE, b.rect.w + dx),
      h: Math.max(MIN_SIZE, b.rect.h + dy),
    });
  drag(edit, moveBox);
  drag(grip, grow);

  const keys = (
    target: HTMLElement,
    apply: (box: Box, dx: number, dy: number) => Box,
  ) =>
    target.addEventListener('keydown', (event) => {
      const dir = ARROWS[event.key];
      const box = selectedBox();
      if (!dir || !box) return;
      event.preventDefault();
      event.stopPropagation();
      replaceBox(apply(box, dir[0] * KEY_STEP, dir[1] * KEY_STEP));
      place();
      schedule();
    });
  keys(edit, moveBox);
  keys(grip, grow);

  const turnNote = el('p', 'status');
  turnNote.setAttribute('role', 'status');
  const showTurned = () => {
    turnNote.textContent = [
      draft.swapped && !single() ? t('review.swapped') : '',
      draft.turned.length ? t('review.turned') : '',
    ]
      .filter(Boolean)
      .join(' ');
  };
  const rotate = secondaryButton(t('frame.rotate'), () => {
    turnStraightened(draft.side, 1);
    turnedHere = true;
    readAgainSoon();
    refresh();
  });
  rotate.setAttribute('aria-label', t(forDoc('frame.rotate.label')));

  /**
   * A reading still running may yet find the photos the other way round from
   * what the person confirmed: Continue waits for it (as long as the patience
   * allows) and, if it does, goes back to the face check instead of exporting.
   */
  let waiting = false;
  const next = primaryButton(t('frame.continue'), async () => {
    if (!passport && draft.readingPending && draft.reading) {
      const run = draft.readingRun;
      waiting = true;
      next.setAttribute('aria-busy', 'true');
      refresh();
      await Promise.race([
        draft.reading,
        new Promise((done) => setTimeout(done, READING_PATIENCE_MS)),
      ]);
      waiting = false;
      next.removeAttribute('aria-busy');
      if (!screen.isConnected) return;
      refresh();
      if (draft.readingRun !== run || readingIsStale(draft) || rereadQueued)
        return;
      if (draft.facesContradicted) {
        facePanel.scrollIntoView({ block: 'center' });
        return;
      }
    }
    syncShare(draft, present());
    navigate('fields');
  });
  const chooseNote = el('p', 'status status-error');
  chooseNote.setAttribute('role', 'alert');
  const faceIsKnown = facesKnown;
  const addSide = secondaryButton('', () => {
    navigate('capture', {
      side: otherSide(present()[0]!),
      adding: true,
      ...(faceIsKnown() && { face: 'known' }),
    });
  });
  const faceNote = el('p', 'status');
  faceNote.setAttribute('role', 'status');
  /** What the person is looking at, once the reading or they said which face it is. */
  function renderAddSide() {
    const only = single() && !passport;
    addSide.hidden = !only;
    faceNote.textContent = '';
    if (!only) return;
    const known = faceIsKnown();
    const slot = present()[0]!;
    faceNote.textContent = known ? t(`review.face.${slot}`) : '';
    addSide.textContent = t(
      known ? `review.add.${otherSide(slot)}` : 'review.add.other',
    );
  }
  const actions = el('div', 'actions');
  actions.append(
    adjust,
    next,
    addSide,
    secondaryButton(t('nav.back'), () =>
      navigate('frame', { side: present().at(-1) ?? 'front' }),
    ),
  );
  screen.append(
    stepHeader(...stepOf('review'), t('review.title')),
    sideSwitch,
    frame,
    faceNote,
    doubts,
    facePanel,
    bw,
    tags,
    boxHint,
    rotate,
    turnNote,
    ocrStatus,
    passport ? modelSwitch : modelDetails,
    chooseNote,
    actions,
  );
  let patience: ReturnType<typeof setTimeout> | undefined;
  let rereadQueued = false;
  let rereadTimer: ReturnType<typeof setTimeout> | undefined;

  /** Shows the reading under way, and says so when it is slow; only the latest reading counts. */
  const watch = (reading: Promise<void>) => {
    const run = draft.readingRun;
    clearTimeout(patience);
    ocrStatus.textContent = t('review.auto.working');
    patience = setTimeout(() => {
      if (draft.readingRun !== run || !draft.readingPending) return;
      draft.readingSlow = true;
      if (!screen.isConnected) return;
      ocrStatus.textContent = t(forDoc('review.auto.slow'));
      refresh();
    }, READING_PATIENCE_MS);
    const leave = router.subscribe((route) => {
      leave();
      if (route.screen === 'review' || draft.readingRun !== run) return;
      if (!draft.readingPending) return;
      clearTimeout(patience);
      abandonReading(draft, !draft.facesConfirmed);
    });
    void reading.then(() => {
      if (draft.readingRun !== run || readingIsStale(draft) || rereadQueued)
        return;
      clearTimeout(patience);
      if (!screen.isConnected) return;
      ocrStatus.textContent = '';
      showTurned();
      refresh();
    });
  };

  /** A turn changes the straightened card: read it again once the person stops turning. Continue waits meanwhile. */
  function readAgainSoon() {
    ocrStatus.textContent = t('review.auto.working');
    clearTimeout(rereadTimer);
    rereadQueued = true;
    rereadTimer = setTimeout(() => {
      rereadQueued = false;
      if (screen.isConnected) watch(readCards(draft, deps.ocr));
    }, REREAD_DEBOUNCE_MS);
  }

  const reading = readCards(draft, deps.ocr);
  refresh();
  showTurned();
  if (draft.readingPending) watch(reading);
  return screen;
}
