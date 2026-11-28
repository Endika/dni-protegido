import { brandMark } from './components/brand-mark';
import { ICONS, el, icon } from './components/dom';
import { LANGS, getLang, setLang, t, type Lang } from './i18n';
import { navigate, router, type Route } from './router';
import type { AppDeps } from './deps';
import { bindHistory } from './history';
import { captureScreen } from './screens/capture';
import { checkScreen } from './screens/check';
import { doneScreen } from './screens/done';
import { fieldsScreen } from './screens/fields';
import { frameScreen } from './screens/frame';
import { helpScreen } from './screens/help';
import { homeScreen } from './screens/home';
import { registryScreen } from './screens/registry';
import { reviewScreen } from './screens/review';
import { summaryScreen } from './screens/summary';

const LANG_NAMES: Record<Lang, string> = {
  es: 'Español',
  eu: 'Euskara',
  ca: 'Català',
  gl: 'Galego',
};

function screenFor(route: Route, deps: AppDeps) {
  switch (route.screen) {
    case 'capture':
      return captureScreen(route, deps);
    case 'frame':
      return frameScreen(route, deps);
    case 'review':
      return reviewScreen(deps);
    case 'fields':
      return fieldsScreen(deps);
    case 'summary':
      return summaryScreen(deps);
    case 'done':
      return doneScreen(deps);
    case 'check':
      return checkScreen(deps);
    case 'registry':
      return registryScreen(deps);
    case 'help':
      return helpScreen(route);
    case 'home':
      return homeScreen();
  }
}

function langPicker(onChange: () => void) {
  const wrap = el('label', 'lang');
  const select = el('select', 'lang-select');
  select.id = 'lang';
  select.setAttribute('aria-label', t('lang.label'));
  for (const lang of LANGS) {
    const option = el('option', '', LANG_NAMES[lang]);
    option.value = lang;
    option.selected = lang === getLang();
    select.append(option);
  }
  select.addEventListener('change', () => {
    setLang(select.value as Lang);
    onChange();
  });
  const face = el('span', 'lang-face');
  face.append(getLang().toUpperCase(), icon(ICONS.chevron));
  wrap.append(select, face);
  return wrap;
}

function header(onLangChange: () => void) {
  const bar = el('header', 'topbar');
  const brand = el('div', 'brand');
  brand.append(brandMark(), el('span', 'brand-name', t('brand.name')));
  bar.append(brand, langPicker(onLangChange));
  return bar;
}

const SOURCE_URL = 'https://github.com/Endika/dni-protegido';

function footer() {
  const foot = el('footer', 'footer');
  const link = (label: string, section?: string) => {
    const a = el('a', '', label);
    a.href = section ? `#${section}` : '#help';
    a.addEventListener('click', (event) => {
      event.preventDefault();
      navigate('help', section ? { section } : undefined);
    });
    return a;
  };
  const code = el('a', '', t('footer.source'));
  code.href = SOURCE_URL;
  code.target = '_blank';
  code.rel = 'noopener noreferrer';
  foot.append(
    `${t('footer.notice')} `,
    link(t('footer.why')),
    link(t('footer.sources'), 'sources'),
    code,
  );
  return foot;
}

export function mountShell(root: HTMLElement, deps: AppDeps) {
  const render = () => {
    const hadFocus = document.activeElement?.id === 'lang';
    const main = el('main', 'main');
    main.append(screenFor(router.current(), deps));
    root.replaceChildren(header(render), main, footer());
    document.documentElement.lang = getLang();
    if (hadFocus) document.getElementById('lang')?.focus();
  };
  router.subscribe(render);
  bindHistory(router);
  render();
}
