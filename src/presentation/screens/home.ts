import { ICONS, el, icon } from '../components/dom';
import { t } from '../i18n';
import { flow, forDoc, resetFlow, setKind } from '../flow';
import { segmented } from '../components/preview';
import type { DocKind } from '../../domain/geometry/document';
import { navigate, type ScreenId } from '../router';
import { resetCheck } from './check';

function action(
  className: string,
  label: string,
  glyph: readonly string[],
  source: 'camera' | 'gallery',
) {
  const button = el('button', `btn ${className}`);
  button.type = 'button';
  button.append(icon(glyph), label);
  button.addEventListener('click', () => {
    resetFlow();
    navigate('capture', { side: 'front', source });
  });
  return button;
}

function link(label: string, target: ScreenId) {
  const button = el('button', 'btn btn-link');
  button.type = 'button';
  button.textContent = label;
  button.addEventListener('click', () => {
    if (target === 'check') resetCheck();
    navigate(target);
  });
  return button;
}

function documentPicker() {
  const wrap = el('div', 'doc-picker');
  const draw = () =>
    wrap.replaceChildren(
      el('p', 'field-label', t('home.doc.label')),
      segmented<DocKind>(
        t('home.doc.label'),
        [
          ['dni', t('home.doc.dni')],
          ['passport', t('home.doc.passport')],
        ],
        flow.kind,
        (kind) => {
          setKind(kind);
          draw();
        },
      ),
    );
  draw();
  return wrap;
}

export function homeScreen() {
  const screen = el('div', 'screen home');
  const actions = el('div', 'actions');
  actions.append(
    action('btn-primary', t('home.photo'), ICONS.camera, 'camera'),
    action('btn-secondary', t('home.gallery'), ICONS.gallery, 'gallery'),
  );
  const airplane = el('p', 'airplane');
  airplane.append(icon(ICONS.plane), el('span', '', t('home.airplane')));
  const more = el('div', 'home-links');
  more.append(
    link(t('home.check'), 'check'),
    link(t('home.registry'), 'registry'),
  );
  screen.append(
    el('h1', 'home-title', t(forDoc('home.title'))),
    documentPicker(),
    actions,
    airplane,
    more,
  );
  return screen;
}
