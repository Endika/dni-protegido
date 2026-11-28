import { checkCopy, type CheckResult } from '../../application/check-copy';
import { secondaryButton } from '../components';
import { ICONS, el, icon } from '../components/dom';
import type { AppDeps } from '../deps';
import { t } from '../i18n';
import { navigate } from '../router';
import { describeCheck } from '../utils/verdict';

type State =
  | { kind: 'idle' }
  | { kind: 'working' }
  | { kind: 'failed'; reason: 'unreadable' | 'generic' }
  | { kind: 'done'; result: CheckResult };

let state: State = { kind: 'idle' };
let repaint: (() => void) | undefined;

export function resetCheck(): void {
  state = { kind: 'idle' };
}

const afterPaint = () =>
  new Promise<void>((resolve) =>
    requestAnimationFrame(() => setTimeout(resolve, 0)),
  );

const TONE_ICON = {
  ok: ICONS.check,
  alert: ICONS.alert,
  neutral: ICONS.info,
} as const;

function verdictCard(result: CheckResult) {
  const view = describeCheck(result, t);
  const card = el('section', `verdict verdict-${view.tone}`);
  card.setAttribute('aria-labelledby', 'verdict-title');
  const head = el('div', 'verdict-head');
  const title = el('h2', 'verdict-title', view.title);
  title.id = 'verdict-title';
  title.tabIndex = -1;
  head.append(icon(TONE_ICON[view.tone]), title);
  card.append(head, el('p', 'verdict-body', view.body));
  for (const line of view.lines) card.append(el('p', 'verdict-line', line));
  if (view.code) {
    card.append(el('p', 'code', view.code));
  }
  return card;
}

export function checkScreen(deps: AppDeps) {
  const screen = el('div', 'screen check');
  const input = el('input', 'file-input');
  input.type = 'file';
  input.accept = 'image/*';
  input.hidden = true;

  const run = async (file: File) => {
    state = { kind: 'working' };
    repaint?.();
    await afterPaint();
    const image = await deps.images.load(file);
    if ('error' in image) {
      state = { kind: 'failed', reason: 'unreadable' };
    } else {
      try {
        state = { kind: 'done', result: await checkCopy(image, deps.protect) };
      } catch {
        state = { kind: 'failed', reason: 'generic' };
      }
    }
    repaint?.();
  };
  input.addEventListener('change', () => {
    const file = input.files?.[0];
    input.value = '';
    if (file) void run(file);
  });

  const pick = (label: string) => {
    const button = el('button', 'btn btn-primary');
    button.type = 'button';
    button.append(icon(ICONS.gallery), label);
    button.addEventListener('click', () => input.click());
    return button;
  };

  const status = el('div', 'status-slot');
  status.setAttribute('role', 'status');
  const result = el('div', 'check-result');
  const actions = el('div', 'actions');
  screen.append(
    el('h1', 'step-title', t('check.title')),
    el('p', 'lead', t('check.lead')),
    status,
    result,
    actions,
    input,
  );

  const paint = () => {
    const kids: HTMLElement[] = [];
    if (state.kind === 'working') {
      kids.push(el('p', 'working', t('check.working')), el('div', 'bar'));
    } else if (state.kind === 'failed') {
      kids.push(
        el(
          'p',
          'status status-error',
          t(
            state.reason === 'unreadable' ? 'check.unreadable' : 'check.failed',
          ),
        ),
      );
    }
    status.replaceChildren(...kids);
    result.replaceChildren(
      ...(state.kind === 'done' ? [verdictCard(state.result)] : []),
    );
    const picker = pick(
      t(state.kind === 'done' ? 'check.again' : 'check.pick'),
    );
    picker.disabled = state.kind === 'working';
    actions.replaceChildren(
      picker,
      secondaryButton(t('nav.home'), () => navigate('home')),
    );
    if (state.kind === 'done') {
      result.querySelector<HTMLElement>('#verdict-title')?.focus();
    }
  };
  repaint = () => {
    if (screen.isConnected) paint();
  };
  paint();
  return screen;
}
