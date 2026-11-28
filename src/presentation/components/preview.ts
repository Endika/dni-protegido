import type { DocKind } from '../../domain/geometry/document';
import { cardHeightOf } from '../../domain/geometry/homography';
import { PREVIEW_W, previewHeight } from '../../domain/image/preview-size';
import { t } from '../i18n';
import { el } from './dom';

export function previewStage(
  label = t('review.preview'),
  kind: DocKind = 'dni',
) {
  const PREVIEW_H = previewHeight(cardHeightOf(kind));
  const stage = el('div', 'preview-stage');
  stage.style.setProperty('--ar', `${PREVIEW_W} / ${PREVIEW_H}`);
  const canvas = el('canvas', 'preview-canvas');
  canvas.width = PREVIEW_W;
  canvas.height = PREVIEW_H;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', label);
  stage.append(canvas);
  return { stage, canvas };
}

/** Runs the redraw at most once per animation frame. */
export function frameScheduler(draw: () => void): () => void {
  let pending = false;
  return () => {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      draw();
    });
  };
}

export function segmented<T extends string>(
  label: string,
  options: readonly (readonly [T, string])[],
  current: T,
  onChange: (value: T) => void,
) {
  const group = el('div', 'bw-switch');
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', label);
  for (const [value, text] of options) {
    const button = el('button', value === current ? 'on' : '', text);
    button.type = 'button';
    button.setAttribute('aria-pressed', String(value === current));
    button.addEventListener('click', () => onChange(value));
    group.append(button);
  }
  return group;
}
