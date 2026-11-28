import { stepHeader } from '../components';
import { ICONS, el, icon } from '../components/dom';
import {
  flow,
  forDoc,
  otherSide,
  otherSideHasMoreCards,
  setSideImage,
  sideOf,
  stepOf,
  useOtherPhotoFor,
} from '../flow';
import type { AppDeps } from '../deps';
import { t } from '../i18n';
import { navigate, type Route } from '../router';

function pickerButton(
  className: string,
  label: string,
  glyph: readonly string[],
  input: HTMLInputElement,
) {
  const button = el('button', `btn ${className}`);
  button.type = 'button';
  button.append(icon(glyph), label);
  button.addEventListener('click', () => input.click());
  return button;
}

function fileInput(camera: boolean) {
  const input = el('input', 'file-input');
  input.type = 'file';
  input.accept = 'image/*';
  if (camera) input.setAttribute('capture', 'environment');
  input.hidden = true;
  return input;
}

let opened: Route | undefined;

/** Lets the browser paint before a long synchronous task. */
const afterPaint = () =>
  new Promise<void>((resolve) =>
    requestAnimationFrame(() => setTimeout(resolve, 0)),
  );

export function captureScreen(route: Route, deps: AppDeps) {
  const side = sideOf(route.state);
  const adding = route.state?.['adding'] === true;
  const face = route.state?.['face'] === 'known' ? side : undefined;
  /** The reading may have moved the photo to the other slot since the button was tapped: the new photo takes whichever is free. */
  const slot = () =>
    adding && flow.sides[side] && !flow.sides[otherSide(side)]
      ? otherSide(side)
      : side;
  const screen = el('div', 'screen capture');
  const status = el('p', 'status');
  status.setAttribute('role', 'status');
  const showError = () => {
    status.textContent = t('capture.unreadable');
    status.className = 'status status-error';
  };
  if (flow.error) showError();

  const camera = fileInput(true);
  const gallery = fileInput(false);
  const buttons: HTMLButtonElement[] = [];
  let used: HTMLButtonElement | undefined;

  const onFile = async (input: HTMLInputElement) => {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    flow.error = undefined;
    status.className = 'status';
    status.textContent = t('capture.opening');
    for (const button of buttons) button.disabled = true;
    const result = await deps.images.load(file);
    if ('error' in result) {
      flow.error = result.error;
      if (!screen.isConnected) return void navigate('capture', { side });
      showError();
      for (const button of buttons) button.disabled = false;
      used?.focus();
      return;
    }
    status.textContent = t(forDoc('capture.detecting'));
    await afterPaint();
    const found = await deps.detector.detect(result, flow.kind);
    const target = slot();
    setSideImage(target, result, found);
    navigate('frame', { side: target });
  };
  for (const input of [camera, gallery]) {
    input.addEventListener('change', () => void onFile(input));
  }

  const actions = el('div', 'actions');
  buttons.push(
    pickerButton('btn-primary', t('home.photo'), ICONS.camera, camera),
    pickerButton('btn-secondary', t('home.gallery'), ICONS.gallery, gallery),
  );
  buttons.forEach((button) =>
    button.addEventListener('click', () => {
      used = button;
    }),
  );
  actions.append(...buttons);
  if (flow.kind !== 'passport' && otherSideHasMoreCards(slot())) {
    const same = el('button', 'btn btn-secondary', t('capture.same'));
    same.type = 'button';
    same.addEventListener('click', () => {
      const target = slot();
      useOtherPhotoFor(target);
      navigate('frame', { side: target });
    });
    actions.append(same);
  }

  screen.append(
    stepHeader(
      ...stepOf(adding ? 'review' : 'photo'),
      t(
        flow.kind === 'passport'
          ? 'capture.passport.title'
          : adding
            ? face
              ? `capture.${face}.title`
              : 'capture.other.title'
            : 'capture.dni.title',
      ),
    ),
    el(
      'p',
      'lead',
      t(
        flow.kind === 'passport'
          ? 'capture.passport.hint'
          : adding
            ? 'capture.back.hint'
            : 'capture.front.hint',
      ),
    ),
    actions,
    status,
    camera,
    gallery,
  );
  const source = route.state?.['source'];
  if (source && opened !== route) {
    opened = route;
    used = buttons[source === 'camera' ? 0 : 1];
    (source === 'camera' ? camera : gallery).click();
  }
  return screen;
}
