import { ProtectError, protectCopy } from '../../application/protect-copy';
import { formatCode, newCode } from '../../domain/copy-code/code';
import { primaryButton, secondaryButton, stepHeader } from '../components';
import { ICONS, el, icon } from '../components/dom';
import type { AppDeps } from '../deps';
import {
  ensureDraft,
  flow,
  forDoc,
  fromIsoDate,
  presentSides,
  stepOf,
  syncShare,
} from '../flow';
import { t, type MessageKey } from '../i18n';
import { navigate, type ScreenId } from '../router';
import { summaryRows, type SummaryRowId } from '../utils/summary';
import { problemOf } from './fields';
import { homeScreen } from './home';

const EDIT_TARGET: Record<SummaryRowId, ScreenId | undefined> = {
  purpose: 'fields',
  recipient: 'fields',
  date: 'fields',
  covered: 'review',
  share: undefined,
};

const ROW_LABEL: Record<SummaryRowId, MessageKey> = {
  purpose: 'summary.row.purpose',
  recipient: 'summary.row.recipient',
  date: 'summary.row.date',
  covered: 'summary.row.covered',
  share: 'summary.row.share',
};

const ERROR_COPY = {
  fields: 'summary.error.fields',
  'seal-too-big': 'summary.error.seal',
  'code-taken': 'summary.error.taken',
} as const;

const afterPaint = () =>
  new Promise<void>((resolve) =>
    requestAnimationFrame(() => setTimeout(resolve, 0)),
  );

function choice(
  name: string,
  value: string,
  label: string,
  checked: boolean,
  onPick: () => void,
) {
  const wrap = el('label', 'choice');
  const input = el('input');
  input.type = 'radio';
  input.name = name;
  input.value = value;
  input.checked = checked;
  input.addEventListener('change', onPick);
  wrap.append(input, el('span', 'choice-face', label));
  return wrap;
}

export function summaryScreen(deps: AppDeps) {
  const cards = flow.cards;
  if (!cards) return homeScreen();
  const draft = ensureDraft(deps.protect.rand, new Date());
  const present = presentSides(cards);
  syncShare(draft, present);
  const bothFaces = present.length > 1;
  const date = fromIsoDate(draft.date);
  if (!date || problemOf(draft)) {
    queueMicrotask(() => navigate('fields'));
    return el('div', 'screen');
  }
  const screen = el('div', 'screen summary');

  const rows = el('div', 'card rows');
  const sides = el('fieldset', 'choices');
  const layout = el('fieldset', 'choices');
  const status = el('p', 'status');
  status.setAttribute('role', 'status');
  const error = el('p', 'status status-error');
  error.setAttribute('role', 'alert');

  const renderRows = () => {
    const list = summaryRows(
      {
        purpose: draft.purpose,
        recipient: draft.recipient,
        date,
        boxes: draft.boxes,
        share: draft.share,
        kind: draft.kind,
      },
      t,
    );
    rows.replaceChildren(
      ...list.map(({ id, value }) => {
        const target = EDIT_TARGET[id];
        const label = t(ROW_LABEL[id]);
        const row = el(target ? 'button' : 'div', 'row');
        if (row instanceof HTMLButtonElement) {
          row.type = 'button';
          row.setAttribute('aria-label', t('summary.change', { label, value }));
          row.addEventListener('click', () => navigate(target!));
        }
        row.append(
          el('span', 'row-label', label),
          el('span', 'row-value', value),
        );
        return row;
      }),
    );
  };

  const renderChoices = () => {
    const { share } = draft;
    const pick = (next: Partial<typeof share>) => () => {
      draft.share = { ...share, ...next };
      draft.sharePicked = true;
      renderRows();
      renderChoices();
    };
    sides.hidden = draft.kind === 'passport' || !bothFaces;
    sides.replaceChildren(
      el('legend', 'field-label', t('summary.sides.legend')),
      choice(
        'sides',
        'front',
        t('share.front'),
        share.sides === 'front',
        pick({ sides: 'front' }),
      ),
      choice(
        'sides',
        'back',
        t('share.back'),
        share.sides === 'back',
        pick({ sides: 'back' }),
      ),
      choice(
        'sides',
        'both',
        t('share.both'),
        share.sides === 'both',
        pick({ sides: 'both' }),
      ),
    );
    layout.hidden = share.sides !== 'both' || draft.kind === 'passport';
    layout.replaceChildren(
      el('legend', 'field-label', t('summary.layout.legend')),
      choice(
        'layout',
        'combined',
        t('share.combined'),
        share.combined,
        pick({ combined: true }),
      ),
      choice(
        'layout',
        'separate',
        t('share.separate'),
        !share.combined,
        pick({ combined: false }),
      ),
    );
  };

  const seal = el('div', 'card seal');
  const codeLine = el('p', 'code', formatCode(draft.code));
  const text = el('div', 'seal-text');
  text.append(
    el(
      'p',
      'seal-title',
      t(draft.qr.enabled ? 'summary.seal.title' : 'summary.seal.title.off'),
    ),
    codeLine,
    el('p', 'status', t('summary.seal.hint')),
  );
  seal.append(el('span', 'seal-mark'), text);

  const airplane = el('p', 'airplane');
  airplane.append(
    icon(ICONS.plane),
    el('span', '', t(forDoc('summary.airplane'))),
  );

  const go = primaryButton(t('summary.go'), async () => {
    go.disabled = true;
    error.textContent = '';
    status.textContent = t('summary.working');
    await afterPaint();
    try {
      const out = await protectCopy(
        {
          ...(cards.front && { front: cards.front }),
          ...(cards.back && { back: cards.back }),
          boxes: draft.boxes,
          fields: { purpose: draft.purpose, recipient: draft.recipient, date },
          mode: draft.mode,
          opacity: draft.opacity,
          share: draft.share,
          qr: draft.qr,
          code: draft.code,
          kind: draft.kind,
        },
        deps.protect,
      );
      flow.result = {
        code: out.code,
        images: out.images,
        parts: out.parts,
        kind: draft.kind,
        sealRequested: draft.qr.enabled,
        sealed: out.sealed,
        files: undefined,
        delivered: false,
      };
      draft.code = newCode(deps.protect.rand);
      navigate('done');
    } catch (e) {
      status.textContent = '';
      if (e instanceof ProtectError && e.reason === 'code-taken') {
        draft.code = newCode(deps.protect.rand);
        codeLine.textContent = formatCode(draft.code);
      }
      error.textContent = t(
        e instanceof ProtectError
          ? ERROR_COPY[e.reason]
          : 'summary.error.generic',
      );
      go.disabled = false;
    }
  });

  const actions = el('div', 'actions');
  actions.append(
    go,
    secondaryButton(t('nav.back'), () => navigate('fields')),
  );
  screen.append(
    stepHeader(...stepOf('summary'), t('summary.title')),
    rows,
    sides,
    layout,
    el(
      'p',
      'status',
      draft.kind === 'passport' || !bothFaces ? '' : t('summary.share.hint'),
    ),
    seal,
    airplane,
    error,
    status,
    actions,
  );
  renderRows();
  renderChoices();
  return screen;
}
