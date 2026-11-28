import type { Detection } from '../../domain/geometry/detect-card';
import { needsCheck, type FramingKind } from '../../domain/geometry/framing';
import { warpToCard } from '../../domain/geometry/homography';
import {
  turnedQuad,
  validateQuad,
  type Point,
  type Quad,
} from '../../domain/geometry/quad';
import { fitLongSide } from '../../domain/image/fit';
import { primaryButton, stepHeader } from '../components';
import { putRaster } from '../components/put-raster';
import { el } from '../components/dom';
import {
  flow,
  forDoc,
  nearestCandidate,
  otherSide,
  rotateSide,
  sideOf,
  stepOf,
  type SideState,
  useOtherPhotoFor,
} from '../flow';
import { t, type MessageKey } from '../i18n';
import { navigate, type Route } from '../router';
import type { AppDeps } from '../deps';
import { captureScreen } from './capture';
import {
  candidateButtons,
  cornersPrompt,
  straightPreview,
  viewFor,
  type View,
} from './frame-extras';

const SVG_NS = 'http://www.w3.org/2000/svg';
const PREVIEW_LONG_SIDE = 1000;
const LOUPE_SIZE = 112;
const LOUPE_ZOOM = 4;
const NUDGE = 1;
const NUDGE_FAST = 10;
const HINTS = {
  detected: 'frame.hint.found',
  choose: 'frame.hint.choose',
  edges: 'frame.hint.edges',
  manual: 'frame.hint.manual',
} as const satisfies Record<FramingKind, MessageKey>;
const hint = (kind: FramingKind): MessageKey => forDoc(HINTS[kind]);
const CORNERS: readonly MessageKey[] = [
  'frame.corner.tl',
  'frame.corner.tr',
  'frame.corner.br',
  'frame.corner.bl',
];
const ARROWS: Record<string, readonly [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

const clamp = (v: number, min: number, max: number) =>
  Math.min(max, Math.max(min, v));

function withPoint(q: Quad, i: number, p: Point): Quad {
  return q.map((old, k) => (k === i ? p : old)) as unknown as Quad;
}

function sourceCanvas(state: SideState) {
  const canvas = el('canvas');
  canvas.width = state.raster.w;
  canvas.height = state.raster.h;
  putRaster(canvas.getContext('2d')!, state.raster);
  return canvas;
}

function previewCanvas(source: HTMLCanvasElement, view: View) {
  const size = fitLongSide(view.w, view.h, PREVIEW_LONG_SIDE);
  const canvas = el('canvas', 'stage-canvas');
  canvas.width = size.w;
  canvas.height = size.h;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', t(forDoc('frame.image')));
  canvas.dataset['imageWidth'] = String(source.width);
  canvas.dataset['imageHeight'] = String(source.height);
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, view.x, view.y, view.w, view.h, 0, 0, size.w, size.h);
  return canvas;
}

function overlay(view: View, candidates: readonly Detection[]) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', `${view.x} ${view.y} ${view.w} ${view.h}`);
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('class', 'stage-overlay');
  svg.setAttribute('aria-hidden', 'true');
  const shade = document.createElementNS(SVG_NS, 'path');
  shade.setAttribute('class', 'stage-shade');
  shade.setAttribute('fill-rule', 'evenodd');
  const halo = document.createElementNS(SVG_NS, 'polygon');
  halo.setAttribute('class', 'stage-halo');
  const edge = document.createElementNS(SVG_NS, 'polygon');
  edge.setAttribute('class', 'stage-edge');
  const outlines = candidates.map((c) => {
    const outline = document.createElementNS(SVG_NS, 'polygon');
    outline.setAttribute('class', 'stage-candidate');
    outline.setAttribute(
      'points',
      c.quad.map((p) => `${p.x},${p.y}`).join(' '),
    );
    return outline;
  });
  svg.append(shade, ...outlines, halo, edge);
  return { svg, shade, halo, edge, outlines };
}

function drawLoupe(
  canvas: HTMLCanvasElement,
  source: HTMLCanvasElement,
  p: Point,
  displayScale: number,
) {
  const ctx = canvas.getContext('2d')!;
  const span = LOUPE_SIZE / (LOUPE_ZOOM * displayScale);
  ctx.fillStyle = '#17202e';
  ctx.fillRect(0, 0, LOUPE_SIZE, LOUPE_SIZE);
  ctx.drawImage(
    source,
    p.x - span / 2,
    p.y - span / 2,
    span,
    span,
    0,
    0,
    LOUPE_SIZE,
    LOUPE_SIZE,
  );
  const mid = LOUPE_SIZE / 2;
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#fff';
  ctx.beginPath();
  ctx.moveTo(mid, 0);
  ctx.lineTo(mid, LOUPE_SIZE);
  ctx.moveTo(0, mid);
  ctx.lineTo(LOUPE_SIZE, mid);
  ctx.stroke();
  ctx.lineWidth = 1;
  ctx.strokeStyle = '#17202e';
  ctx.stroke();
}

function warpAll(): boolean {
  const { front, back } = flow.sides;
  if (flow.kind === 'passport') {
    if (!front) return false;
    flow.cards = { front: warpToCard(front.raster, front.quad, 'passport') };
    return true;
  }
  if (!front && !back) return false;
  flow.cards = {
    ...(front && { front: warpToCard(front.raster, front.quad) }),
    ...(back && { back: warpToCard(back.raster, back.quad) }),
  };
  return true;
}

/** Whatever face there is goes to the review, which offers the other one. */
function advance() {
  if (warpAll()) navigate('review');
}

export function frameScreen(route: Route, deps: AppDeps) {
  const side = sideOf(route.state);
  const state = flow.sides[side];
  if (!state) return captureScreen(route, deps);

  const { w, h } = state.raster;
  const { framing } = state;
  const crop = viewFor(framing.candidates, w, h);
  const source = sourceCanvas(state);
  const screen = el('div', 'screen frame');
  const stage = el('div', 'stage');
  stage.style.setProperty('--ar', String(crop.w / crop.h));
  const view = overlay(crop, framing.candidates);
  const loupe = el('canvas', 'loupe');
  loupe.width = loupe.height = LOUPE_SIZE;
  loupe.hidden = true;
  loupe.setAttribute('aria-hidden', 'true');
  const warning = el('p', 'status status-error');
  warning.setAttribute('role', 'alert');
  const passport = flow.kind === 'passport';
  const straight = straightPreview(flow.kind);
  const refreshStraight = () =>
    straight.draw(
      state.raster,
      validateQuad(state.quad, w, h).ok ? state.quad : undefined,
    );
  const rotate = el(
    'button',
    'btn btn-secondary straight-turn',
    t('frame.rotate'),
  );
  rotate.type = 'button';
  rotate.setAttribute('aria-label', t(forDoc('frame.rotate.label')));
  rotate.addEventListener('click', () => {
    rotateSide(side);
    render();
    refreshStraight();
  });
  straight.wrap.append(rotate);
  const proceed = advance;
  const prompt = cornersPrompt(
    () => {
      state.adjusted = true;
      proceed();
    },
    () => {
      prompt.box.hidden = true;
      actions.hidden = false;
      handles[0]!.handle.focus();
    },
    framing.kind !== 'manual',
  );
  /** Corners nobody found pass only once a person has moved one; going on as they are takes the guard's explicit override. */
  const next = primaryButton(t('frame.continue'), () => {
    if (!needsCheck(state.framing) || state.placed) return proceed();
    actions.hidden = true;
    prompt.box.hidden = false;
    prompt.adjust.focus();
  });
  const retake = el('button', 'btn btn-secondary', t('frame.retake'));
  retake.type = 'button';
  retake.addEventListener('click', () =>
    navigate('capture', {
      side,
      ...(state.added && { adding: true }),
    }),
  );

  const handles = CORNERS.map((label, i) => {
    const handle = el('button', 'handle');
    handle.type = 'button';
    handle.setAttribute('aria-label', t(label));
    handle.append(el('span', 'handle-dot'));
    return { handle, i };
  });

  const render = () => {
    const q = state.quad;
    const points = q.map((p) => `${p.x},${p.y}`).join(' ');
    view.halo.setAttribute('points', points);
    view.edge.setAttribute('points', points);
    view.shade.setAttribute(
      'd',
      `M${crop.x} ${crop.y}h${crop.w}v${crop.h}h${-crop.w}Z M${q.map((p) => `${p.x} ${p.y}`).join('L')}Z`,
    );
    for (const { handle, i } of handles) {
      handle.style.setProperty(
        'left',
        `${((q[i]!.x - crop.x) / crop.w) * 100}%`,
      );
      handle.style.setProperty(
        'top',
        `${((q[i]!.y - crop.y) / crop.h) * 100}%`,
      );
    }
    view.outlines.forEach((outline, i) =>
      outline.classList.toggle('on', i === chosen),
    );
    offered.forEach(({ button, tag }, i) => {
      button.setAttribute('aria-pressed', String(i === chosen));
      tag.textContent = t(
        i === chosen ? 'frame.candidate.chosen' : 'frame.candidate.use',
      );
    });
    const ok = validateQuad(q, w, h).ok;
    next.disabled = !ok;
    warning.textContent = ok ? '' : t(forDoc('frame.invalid'));
  };

  const showLoupe = (i: number) => {
    const p = state.quad[i]!;
    const scale = stage.getBoundingClientRect().width / crop.w;
    loupe.classList.toggle('loupe-bottom', p.y < crop.y + crop.h / 2);
    loupe.hidden = false;
    drawLoupe(loupe, source, p, scale || 1);
  };

  const moveTo = (i: number, p: Point) => {
    state.adjusted = true;
    state.placed = true;
    state.quad = withPoint(state.quad, i, {
      x: clamp(p.x, crop.x, crop.x + crop.w),
      y: clamp(p.y, crop.y, crop.y + crop.h),
    });
    render();
    showLoupe(i);
  };

  for (const { handle, i } of handles) {
    let grab: Point | undefined;
    handle.addEventListener('pointerdown', (event) => {
      handle.setPointerCapture(event.pointerId);
      const box = stage.getBoundingClientRect();
      const p = state.quad[i]!;
      grab = {
        x: event.clientX - (box.left + ((p.x - crop.x) / crop.w) * box.width),
        y: event.clientY - (box.top + ((p.y - crop.y) / crop.h) * box.height),
      };
      showLoupe(i);
      event.preventDefault();
    });
    handle.addEventListener('pointermove', (event) => {
      if (!grab) return;
      const box = stage.getBoundingClientRect();
      moveTo(i, {
        x: crop.x + ((event.clientX - grab.x - box.left) / box.width) * crop.w,
        y: crop.y + ((event.clientY - grab.y - box.top) / box.height) * crop.h,
      });
    });
    const release = () => {
      if (grab) refreshStraight();
      grab = undefined;
      if (document.activeElement !== handle) loupe.hidden = true;
    };
    handle.addEventListener('pointerup', release);
    handle.addEventListener('pointercancel', release);
    handle.addEventListener('focus', () => showLoupe(i));
    handle.addEventListener('blur', () => {
      loupe.hidden = true;
    });
    handle.addEventListener('keydown', (event) => {
      const dir = ARROWS[event.key];
      if (!dir) return;
      event.preventDefault();
      const scale = stage.getBoundingClientRect().width / crop.w || 1;
      const step = (event.shiftKey ? NUDGE_FAST : NUDGE) / scale;
      const p = state.quad[i]!;
      moveTo(i, { x: p.x + dir[0] * step, y: p.y + dir[1] * step });
      refreshStraight();
    });
  }

  const pick = (index: number) => {
    chosen = index;
    const candidate = framing.candidates[index]!;
    state.adjusted = true;
    state.placed = candidate.rough !== true;
    state.framing = { ...framing, rough: candidate.rough === true };
    state.quad = turnedQuad(candidate.quad, state.turns);
    render();
    refreshStraight();
  };
  let chosen =
    framing.kind === 'choose'
      ? nearestCandidate(framing.candidates, state.quad)
      : undefined;
  const offered =
    framing.kind === 'choose'
      ? candidateButtons(framing.candidates, crop, pick)
      : [];

  stage.append(
    previewCanvas(source, crop),
    view.svg,
    ...offered.map(({ button }) => button),
    ...handles.map(({ handle }) => handle),
    loupe,
  );
  const actions = el('div', 'actions');
  actions.append(next);
  if (
    !passport &&
    !flow.sides[otherSide(side)] &&
    framing.candidates.length === 2
  ) {
    const other = el('button', 'btn btn-secondary', t('frame.other'));
    other.type = 'button';
    other.addEventListener('click', () => {
      useOtherPhotoFor(otherSide(side));
      navigate('frame', { side: otherSide(side) });
    });
    actions.append(other);
  }
  actions.append(retake);
  screen.append(
    stepHeader(...stepOf(state.added ? 'review' : 'photo'), t('frame.title')),
    el('p', 'lead', t(hint(framing.kind))),
    stage,
    straight.wrap,
    warning,
    actions,
    prompt.box,
  );
  render();
  refreshStraight();
  return screen;
}
