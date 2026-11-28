import { formatCode } from '../../domain/copy-code/code';
import { primaryButton, secondaryButton } from '../components';
import { ICONS, el, icon } from '../components/dom';
import { previewStage } from '../components/preview';
import type { AppDeps } from '../deps';
import { flow, resetFlow } from '../flow';
import { t } from '../i18n';
import { navigate } from '../router';
import { exportNames, sealMissing } from '../utils/summary';
import { homeScreen } from './home';

export function doneScreen(deps: AppDeps) {
  const result = flow.result;
  if (!result) return homeScreen();
  const code = formatCode(result.code);
  const screen = el('div', 'screen done');

  const thumbs = el('div', 'thumbs');
  result.images.forEach((image, i) => {
    const { stage, canvas } = previewStage(
      t('done.image', { n: i + 1, total: result.images.length }),
    );
    stage.style.setProperty('--ar', `${image.w} / ${image.h}`);
    deps.preview.draw(canvas, image, {
      mode: 'color',
      boxes: [],
    });
    const frame = el('div', 'card preview-card');
    frame.append(stage);
    thumbs.append(frame);
  });

  const status = el('p', 'status');
  status.setAttribute('role', 'status');
  status.textContent = t('done.preparing');
  const share = primaryButton(t('done.share'));
  share.disabled = true;

  const names = exportNames(code, result.parts, result.kind);
  result.files ??= Promise.all(
    result.images.map(async (image, i) =>
      deps.export.toFile(await deps.export.encode(image), names[i]!),
    ),
  );
  result.files.then(
    (files) => {
      if (!screen.isConnected) return;
      share.textContent = t(
        deps.export.canShare(files) ? 'done.share' : 'done.save',
      );
      share.disabled = false;
      status.textContent = '';
      share.onclick = async () => {
        share.disabled = true;
        const outcome = await deps.export.share(files);
        if (outcome !== 'cancelled') result.delivered = true;
        share.disabled = false;
        status.textContent =
          outcome === 'shared'
            ? t('done.shared')
            : outcome === 'saved'
              ? t('done.saved')
              : '';
      };
    },
    () => {
      status.className = 'status status-error';
      status.textContent = t('done.failed');
    },
  );

  const reallyRestart = () => {
    deps.export.release();
    resetFlow();
    navigate('home');
  };
  const confirm = el('div', 'card confirm');
  confirm.hidden = true;
  const restart = secondaryButton(t('done.restart'), () => {
    if (result.delivered) return reallyRestart();
    confirm.hidden = false;
    restart.hidden = true;
    confirm.querySelector('button')?.focus();
  });
  const sure = secondaryButton(t('done.confirm.yes'), reallyRestart);
  const keep = primaryButton(t('done.confirm.no'), () => {
    confirm.hidden = true;
    restart.hidden = false;
    restart.focus();
  });
  confirm.append(el('p', '', t('done.confirm')), sure, keep);
  const codeCard = el('div', 'card seal');
  const text = el('div', 'seal-text');
  text.append(el('p', 'seal-title', t('done.code')), el('p', 'code', code));
  codeCard.append(el('span', 'seal-mark'), text);

  const actions = el('div', 'actions');
  actions.append(
    share,
    restart,
    confirm,
    el('p', 'status', t('done.restart.hint')),
  );
  const unsealed = el('div', 'risk');
  const unsealedLine = el('p', 'risk-line', t('done.unsealed'));
  unsealedLine.prepend(icon(ICONS.info));
  unsealed.append(unsealedLine);
  unsealed.hidden = !sealMissing(result);
  screen.append(
    el('h1', 'step-title', t('done.title')),
    el('p', 'lead', t('done.hint')),
    unsealed,
    codeCard,
    thumbs,
    status,
    actions,
  );
  return screen;
}
