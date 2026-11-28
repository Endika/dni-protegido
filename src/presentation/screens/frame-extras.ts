import type { Detection } from '../../domain/geometry/detect-card';
import type { DocKind } from '../../domain/geometry/document';
import {
  CARD_W,
  cardHeightOf,
  warpToSize,
} from '../../domain/geometry/homography';
import type { Quad } from '../../domain/geometry/quad';
import type { Raster } from '../../domain/image/pixels';
import { primaryButton } from '../components';
import { putRaster } from '../components/put-raster';
import { ICONS, el, icon } from '../components/dom';
import { forDoc } from '../flow';
import { t } from '../i18n';

export const STRAIGHT_W = 240;
const straightHeight = (kind: DocKind) =>
  Math.round((STRAIGHT_W * cardHeightOf(kind)) / CARD_W);

/** The warped card at thumbnail size, with its caption. */
export function straightPreview(kind: DocKind = 'dni') {
  const STRAIGHT_H = straightHeight(kind);
  const wrap = el('figure', 'straight');
  const canvas = el('canvas', 'straight-canvas');
  canvas.width = STRAIGHT_W;
  canvas.height = STRAIGHT_H;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', t(forDoc('frame.straight.alt')));
  wrap.append(
    canvas,
    el('figcaption', 'straight-caption', t(forDoc('frame.straight'))),
  );
  const draw = (raster: Raster, quad: Quad | undefined) => {
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, STRAIGHT_W, STRAIGHT_H);
    if (!quad) return;
    const out = warpToSize(raster, quad, STRAIGHT_W, STRAIGHT_H);
    putRaster(ctx, out);
  };
  return { wrap, draw };
}

export interface View {
  x: number;
  y: number;
  w: number;
  h: number;
}

const MARGIN = 0.08;

/** The part of the photo the stage shows: all of it, or, among several cards, the area they occupy. */
export function viewFor(
  candidates: readonly Detection[],
  w: number,
  h: number,
): View {
  if (candidates.length < 2) return { x: 0, y: 0, w, h };
  const points = candidates.flatMap((c) => c.quad);
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const pad =
    MARGIN *
    Math.max(
      Math.max(...xs) - Math.min(...xs),
      Math.max(...ys) - Math.min(...ys),
    );
  const x0 = Math.max(0, Math.min(...xs) - pad);
  const y0 = Math.max(0, Math.min(...ys) - pad);
  return {
    x: x0,
    y: y0,
    w: Math.min(w, Math.max(...xs) + pad) - x0,
    h: Math.min(h, Math.max(...ys) + pad) - y0,
  };
}

const percent = (v: number) => `${(v * 100).toFixed(2)}%`;

/** One tap target per offered card, shaped like the card so neighbours never overlap. */
export function candidateButtons(
  candidates: readonly Detection[],
  view: View,
  onPick: (index: number) => void,
) {
  return candidates.map((c, index) => {
    const xs = c.quad.map((p) => p.x);
    const ys = c.quad.map((p) => p.y);
    const [x0, y0] = [Math.min(...xs), Math.min(...ys)];
    const [bw, bh] = [Math.max(...xs) - x0, Math.max(...ys) - y0];
    const button = el('button', 'candidate');
    button.type = 'button';
    button.setAttribute(
      'aria-label',
      t(forDoc('frame.candidate.label'), {
        n: index + 1,
        total: candidates.length,
      }),
    );
    button.style.left = percent((x0 - view.x) / view.w);
    button.style.top = percent((y0 - view.y) / view.h);
    button.style.width = percent(bw / view.w);
    button.style.height = percent(bh / view.h);
    button.style.clipPath = `polygon(${c.quad
      .map((p) => `${percent((p.x - x0) / bw)} ${percent((p.y - y0) / bh)}`)
      .join(', ')})`;
    const tag = el('span', 'candidate-tag');
    button.append(tag);
    button.addEventListener('click', () => onPick(index));
    return { button, tag };
  });
}

/**
 * The one-time warning when nobody found or placed the corners: adjusting them
 * is the default action, going on as they are takes the separate, explicit one.
 */
export function cornersPrompt(
  onYes: () => void,
  onAdjust: () => void,
  unsure = false,
) {
  const box = el('div', 'confirm risk');
  box.setAttribute('role', 'alertdialog');
  box.setAttribute('aria-labelledby', 'confirm-question');
  box.hidden = true;
  const question = el(
    'p',
    'confirm-question',
    t(
      unsure
        ? 'frame.confirm.question.rough'
        : forDoc('frame.confirm.question'),
    ),
  );
  question.id = 'confirm-question';
  question.prepend(icon(ICONS.info));
  const adjust = primaryButton(t('frame.confirm.adjust'), onAdjust);
  const yes = el('button', 'btn btn-secondary', t('frame.confirm.yes'));
  yes.type = 'button';
  yes.addEventListener('click', onYes);
  box.append(question, adjust, yes);
  return { box, adjust };
}
