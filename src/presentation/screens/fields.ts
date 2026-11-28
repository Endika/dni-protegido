import {
  QR_CORNERS,
  qrRect,
  QR_SIDE,
  sealFingerprintBytes,
} from '../../application/export-layout';
import type { SealCorner } from '../../domain/seal/placement';
import type { DocKind } from '../../domain/geometry/document';
import { CARD_W, cardHeightOf } from '../../domain/geometry/homography';
import {
  MIN_OPACITY,
  layoutWatermark,
  validateFields,
  watermarkLine,
} from '../../domain/watermark/layout';
import { sealTextAllowed, sealTextBytesLeft } from '../../domain/seal/format';
import { primaryButton, secondaryButton, stepHeader } from '../components';
import { el } from '../components/dom';
import { frameScheduler, previewStage, segmented } from '../components/preview';
import type { AppDeps } from '../deps';
import {
  cardOf,
  forDoc,
  ensureDraft,
  flow,
  fromIsoDate,
  presentSides,
  stepOf,
  syncShare,
  type Side,
} from '../flow';
import { t, type MessageKey } from '../i18n';
import { navigate } from '../router';
import { homeScreen } from './home';

const MAX_OPACITY = 0.8;
const SAMPLE_SEAL = Uint8Array.from({ length: 250 }, (_, i) => (i * 73) & 255);

function textField(
  id: string,
  label: string,
  value: string,
  example: string,
  onInput: (value: string) => void,
) {
  const wrap = el('div', 'field');
  const name = el('label', 'field-label', label);
  name.htmlFor = id;
  const input = el('input', 'input');
  input.id = id;
  input.type = 'text';
  input.value = value;
  input.placeholder = example;
  input.autocomplete = 'off';
  input.enterKeyHint = 'next';
  input.addEventListener('input', () => onInput(input.value));
  wrap.append(name, input);
  return wrap;
}

export function problemOf(draft: {
  kind: DocKind;
  purpose: string;
  recipient: string;
  date: string;
}): MessageKey | undefined {
  const date = fromIsoDate(draft.date);
  if (!date) return 'fields.date.invalid';
  const check = validateFields({
    purpose: draft.purpose,
    recipient: draft.recipient,
    date,
  });
  if (!check.ok) {
    return check.reason === 'empty' ? 'fields.empty' : 'fields.max';
  }
  const [purpose, recipient] = [draft.purpose.trim(), draft.recipient.trim()];
  if (!sealTextAllowed(purpose) || !sealTextAllowed(recipient)) {
    return 'fields.symbols';
  }
  if (
    sealTextBytesLeft(purpose, recipient, sealFingerprintBytes(draft.kind)) < 0
  )
    return 'fields.tooLong';
  return undefined;
}

export function fieldsScreen(deps: AppDeps) {
  const cards = flow.cards;
  if (!cards) return homeScreen();
  const draft = ensureDraft(deps.protect.rand, new Date());
  const screen = el('div', 'screen fields');

  const { stage, canvas } = previewStage(
    t(forDoc('fields.preview')),
    draft.kind,
  );
  const frame = el('div', 'card preview-card');
  frame.append(stage);
  syncShare(draft, presentSides(cards));
  const present = presentSides(cards);
  if (!cards[draft.side]) draft.side = present[0] ?? 'front';
  const switchable = draft.kind !== 'passport' && present.length === 2;
  const sideSwitch = el('div', 'switch-row');
  let sealImage: ReturnType<typeof deps.protect.qr.draw> | undefined;
  const sample = () =>
    (sealImage ??= deps.protect.qr.draw(SAMPLE_SEAL, QR_SIDE));

  const draw = () => {
    const date = fromIsoDate(draft.date) ?? new Date();
    const line = watermarkLine(
      {
        purpose: draft.purpose.trim() || t('fields.purpose.example'),
        recipient: draft.recipient.trim() || t('fields.recipient.example'),
        date,
      },
      draft.code,
    );
    const side = draft.side;
    const seed = side === 'back' ? draft.code + 1 : draft.code;
    deps.preview.draw(canvas, cardOf(cards, side), {
      mode: draft.mode,
      boxes: draft.boxes[side],
      watermark: {
        runs: layoutWatermark(CARD_W, cardHeightOf(draft.kind), line, seed),
        opacity: draft.opacity,
      },
      ...(draft.qr.enabled && {
        qr: {
          image: sample(),
          rect: qrRect(CARD_W, cardHeightOf(draft.kind), draft.qr.corner),
        },
      }),
    });
  };
  const schedule = frameScheduler(draw);

  const counter = el('p', 'counter');
  const problem = el('p', 'status status-error');
  problem.setAttribute('role', 'alert');
  const next = primaryButton(t('frame.continue'), () => navigate('summary'));

  const update = () => {
    const left = sealTextBytesLeft(
      draft.purpose.trim(),
      draft.recipient.trim(),
      sealFingerprintBytes(draft.kind),
    );
    counter.textContent = t('fields.left', { n: left });
    counter.classList.toggle('counter-over', left < 0);
    const key = problemOf(draft);
    const touched = draft.purpose !== '' || draft.recipient !== '';
    const show = key && (touched || key === 'fields.date.invalid');
    problem.textContent = show ? t(key) : '';
    next.disabled = key !== undefined;
    schedule();
  };

  const fieldsRow = el('div', 'card form');
  const date = el('div', 'field');
  const dateLabel = el('label', 'field-label', t('fields.date'));
  dateLabel.htmlFor = 'date';
  const dateInput = el('input', 'input');
  dateInput.id = 'date';
  dateInput.type = 'date';
  dateInput.value = draft.date;
  dateInput.addEventListener('input', () => {
    draft.date = dateInput.value;
    update();
  });
  date.append(dateLabel, dateInput);

  const opacity = el('div', 'field');
  const opacityLabel = el('label', 'field-label', t('fields.opacity'));
  opacityLabel.htmlFor = 'opacity';
  const range = el('input', 'range');
  range.id = 'opacity';
  range.type = 'range';
  range.min = String(MIN_OPACITY);
  range.max = String(MAX_OPACITY);
  range.step = '0.01';
  range.value = String(draft.opacity);
  range.addEventListener('input', () => {
    draft.opacity = Number(range.value);
    schedule();
  });
  opacity.append(
    opacityLabel,
    range,
    el('p', 'status', t('fields.opacity.hint')),
  );

  const qrBox = el('details', 'card fold');
  qrBox.append(el('summary', '', t('fields.qr.more')));
  const qrBody = el('div', 'field qr-options');
  qrBox.append(qrBody);
  const renderSide = () => {
    sideSwitch.hidden = !switchable;
    if (!switchable) return;
    sideSwitch.replaceChildren(
      segmented<Side>(
        t('review.side.label'),
        [
          ['front', t('review.side.front')],
          ['back', t('review.side.back')],
        ],
        draft.side,
        (picked) => {
          draft.side = picked;
          renderSide();
          schedule();
        },
      ),
    );
  };
  const renderQr = () => {
    const on = draft.qr.enabled;
    const hint = (key: MessageKey) => el('p', 'status', t(key));
    const corners = segmented<SealCorner>(
      t('fields.qr.corner.label'),
      QR_CORNERS.map((c) => [c, t(`fields.qr.corner.${c}`)] as const),
      draft.qr.corner,
      (corner) => {
        draft.qr = { ...draft.qr, corner };
        renderQr();
        schedule();
      },
    );
    qrBody.replaceChildren(
      el('p', 'field-label', t('fields.qr.label')),
      segmented<'on' | 'off'>(
        t('fields.qr.label'),
        [
          ['on', t('fields.qr.on')],
          ['off', t('fields.qr.off')],
        ],
        on ? 'on' : 'off',
        (pick) => {
          draft.qr = { ...draft.qr, enabled: pick === 'on' };
          renderQr();
          schedule();
        },
      ),
      ...(on
        ? [
            el('p', 'field-label', t('fields.qr.corner.label')),
            corners,
            hint('fields.qr.cover'),
          ]
        : [hint('fields.qr.off.note')]),
    );
  };

  const countRow = el('div', 'count-row');
  countRow.append(counter, el('p', 'status', t('fields.left.hint')));

  fieldsRow.append(
    textField(
      'purpose',
      t('fields.purpose'),
      draft.purpose,
      t('fields.purpose.example'),
      (v) => {
        draft.purpose = v;
        update();
      },
    ),
    textField(
      'recipient',
      t('fields.recipient'),
      draft.recipient,
      t('fields.recipient.example'),
      (v) => {
        draft.recipient = v;
        update();
      },
    ),
    countRow,
    date,
  );

  const actions = el('div', 'actions');
  actions.append(
    next,
    secondaryButton(t('nav.back'), () => navigate('review')),
  );
  screen.append(
    stepHeader(...stepOf('fields'), t('fields.title')),
    sideSwitch,
    frame,
    fieldsRow,
    opacity,
    qrBox,
    problem,
    actions,
  );
  renderSide();
  renderQr();
  update();
  return screen;
}
