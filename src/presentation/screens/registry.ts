import type { RegistryEntry } from '../../application/ports';
import { formatCode } from '../../domain/copy-code/code';
import { formatDate } from '../../domain/watermark/layout';
import { secondaryButton } from '../components';
import { ICONS, el, icon } from '../components/dom';
import type { AppDeps } from '../deps';
import { fromIsoDate } from '../flow';
import { t, type MessageKey } from '../i18n';
import { navigate } from '../router';

const SIDES: Record<RegistryEntry['sides'], MessageKey> = {
  front: 'share.front',
  back: 'share.back',
  both: 'share.both',
};

const newestFirst = (entries: readonly RegistryEntry[]) =>
  entries
    .map((entry, i) => ({ entry, i }))
    .sort((a, b) => b.entry.date.localeCompare(a.entry.date) || b.i - a.i)
    .map(({ entry }) => entry);

const shownDate = (iso: string) => {
  const d = fromIsoDate(iso);
  return d ? formatDate(d) : iso;
};

export function keyLossWarning() {
  const note = el('p', 'warning');
  note.append(icon(ICONS.alert), el('span', '', t('keyloss.warning')));
  return note;
}

export function registryScreen(deps: AppDeps) {
  const registry = deps.protect.registry;
  const screen = el('div', 'screen registry');
  let confirmingAll = false;
  let deleting: number | undefined;
  let entries: readonly RegistryEntry[] | undefined;
  let failed = false;

  const load = async () => {
    try {
      entries = newestFirst(await registry.list());
      failed = false;
    } catch {
      failed = true;
    }
    paint();
  };

  const attempt = async (action: () => Promise<void>) => {
    try {
      await action();
    } catch {
      failed = true;
      paint();
      return;
    }
    await load();
  };

  const focus = (selector: string) =>
    screen.querySelector<HTMLElement>(selector)?.focus();

  const confirmRow = (e: RegistryEntry) => {
    const box = el('div', 'copy-confirm');
    const text = el(
      'p',
      'confirm-text',
      t('registry.delete.confirm', { code: formatCode(e.code) }),
    );
    text.tabIndex = -1;
    const yes = el('button', 'btn btn-primary', t('registry.delete.yes'));
    yes.type = 'button';
    yes.addEventListener('click', () => {
      deleting = undefined;
      void attempt(() => registry.remove(e.code));
    });
    const no = secondaryButton(t('registry.confirm.no'), () => {
      deleting = undefined;
      paint();
      focus(`[data-code="${e.code}"]`);
    });
    const actions = el('div', 'copy-confirm-actions');
    actions.append(yes, no);
    box.append(text, actions);
    return box;
  };

  const row = (e: RegistryEntry) => {
    const item = el('li', 'copy');
    if (deleting === e.code) {
      item.append(confirmRow(e));
      return item;
    }
    const text = el('div', 'copy-text');
    text.append(
      el('p', 'code', formatCode(e.code)),
      el('p', 'copy-who', `${e.recipient} · ${e.purpose}`),
      el(
        'p',
        'copy-meta',
        `${shownDate(e.date)} · ${t(e.document === 'passport' ? 'summary.passport.page' : SIDES[e.sides])}`,
      ),
    );
    const del = el('button', 'btn btn-quiet', t('registry.delete'));
    del.type = 'button';
    del.dataset['code'] = String(e.code);
    del.setAttribute(
      'aria-label',
      t('registry.delete.label', { code: formatCode(e.code) }),
    );
    del.addEventListener('click', () => {
      deleting = e.code;
      confirmingAll = false;
      paint();
      focus('.copy .confirm-text');
    });
    item.append(text, del);
    return item;
  };

  const clearArea = (n: number) => {
    const wrap = el('div', confirmingAll ? 'confirm' : 'clear-all');
    if (!confirmingAll) {
      wrap.append(
        secondaryButton(t('registry.clear'), () => {
          confirmingAll = true;
          deleting = undefined;
          paint();
          focus('.confirm > .confirm-text');
        }),
      );
      return wrap;
    }
    const text = el('p', 'confirm-text', t('registry.confirm', { n }));
    text.tabIndex = -1;
    const yes = el('button', 'btn btn-primary', t('registry.confirm.yes'));
    yes.type = 'button';
    yes.addEventListener('click', () => {
      confirmingAll = false;
      void attempt(() => registry.clear());
    });
    const no = secondaryButton(t('registry.confirm.no'), () => {
      confirmingAll = false;
      paint();
      focus('.clear-all > .btn');
    });
    wrap.append(text, yes, no);
    return wrap;
  };

  const paint = () => {
    const parts: Node[] = [
      el('h1', 'step-title', t('registry.title')),
      keyLossWarning(),
    ];
    if (failed) {
      parts.push(el('p', 'status status-error', t('registry.failed')));
    }
    if (entries === undefined) {
      if (!failed) parts.push(el('p', 'lead', ''));
    } else if (entries.length === 0) {
      parts.push(el('p', 'lead empty', t('registry.empty')));
    } else {
      const n = entries.length;
      parts.push(
        el(
          'p',
          'lead',
          n === 1 ? t('registry.count.one') : t('registry.count', { n }),
        ),
      );
      const list = el('ul', 'copies');
      list.append(...entries.map(row));
      parts.push(list, clearArea(n));
    }
    parts.push(secondaryButton(t('nav.home'), () => navigate('home')));
    screen.replaceChildren(...parts);
  };

  paint();
  void load();
  return screen;
}
