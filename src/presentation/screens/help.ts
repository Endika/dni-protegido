import { el } from '../components/dom';
import { t, type MessageKey } from '../i18n';
import { navigate, type Route } from '../router';
import { secondaryButton } from '../components';
import { SOURCES } from '../utils/sources';
import { keyLossWarning } from './registry';
import { formatDate } from '../../domain/watermark/layout';
import { fromIsoDate } from '../flow';

const STEPS = ['frame', 'cover', 'mark', 'bw', 'sides'] as const;
const LAYERS = ['watermark', 'code', 'hidden', 'seal'] as const;

function block(title: string, ...paragraphs: (string | Node)[]) {
  const section = el('section', 'help-block');
  section.append(el('h3', 'help-h3', title));
  for (const p of paragraphs) {
    section.append(typeof p === 'string' ? el('p', '', p) : p);
  }
  return section;
}

function layer(id: (typeof LAYERS)[number]) {
  const key = (part: string) => `help.layer.${id}.${part}` as MessageKey;
  const section = el('section', 'help-block');
  const does = el('p');
  does.append(el('strong', '', `${t('help.layer.does')}. `), t(key('does')));
  const doesnt = el('p');
  doesnt.append(
    el('strong', '', `${t('help.layer.doesnt')}. `),
    t(key('doesnt')),
  );
  section.append(el('h3', 'help-h3', t(key('title'))), does, doesnt);
  return section;
}

function sourceList() {
  const list = el('ul', 'sources');
  for (const s of SOURCES) {
    const item = el('li');
    const link = el('a', '', s.name);
    link.href = s.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    const hidden = el('span', 'sr-only', ` ${t('help.sources.newtab')}`);
    link.append(hidden);
    const date = fromIsoDate(s.date);
    item.append(
      link,
      el(
        'span',
        'source-date',
        t('help.sources.published', {
          date: date ? formatDate(date) : s.date,
        }),
      ),
    );
    list.append(item);
  }
  return list;
}

export function helpScreen(route: Route) {
  const screen = el('div', 'screen help');
  const sources = el('section', 'help-sources');
  sources.id = 'sources';
  const sourcesTitle = el('h2', 'help-h2', t('help.sources.title'));
  sourcesTitle.tabIndex = -1;
  sources.append(
    sourcesTitle,
    el('p', '', t('help.sources.intro')),
    sourceList(),
  );

  const steps = el('section', 'help-group');
  steps.append(el('h2', 'help-h2', t('help.steps.title')));
  for (const id of STEPS) {
    steps.append(
      block(
        t(`help.step.${id}.title` as MessageKey),
        t(`help.step.${id}.body` as MessageKey),
      ),
    );
  }

  steps.append(block(t('help.passport.title'), t('help.passport.body')));

  const layers = el('section', 'help-group');
  layers.append(
    el('h2', 'help-h2', t('help.layers.title')),
    el('p', 'lead', t('help.layers.lead')),
    ...LAYERS.map(layer),
  );

  const more = el('section', 'help-group');
  more.append(
    el('h2', 'help-h2', t('help.more.title')),
    block(t('help.hotel.title'), t('help.hotel.body')),
    block(t('help.airplane.title'), t('help.airplane.body')),
    block(t('help.keyloss.title'), keyLossWarning(), t('help.keyloss.body')),
    block(t('help.unofficial.title'), t('help.unofficial.body')),
  );

  screen.append(
    el('h1', 'step-title', t('help.title')),
    el('p', 'lead', t('help.lead')),
    steps,
    layers,
    more,
    sources,
    secondaryButton(t('nav.home'), () => navigate('home')),
  );
  if (route.state?.['section'] === 'sources') {
    requestAnimationFrame(() => {
      sources.scrollIntoView({ block: 'start' });
      sourcesTitle.focus({ preventScroll: true });
    });
  }
  return screen;
}
