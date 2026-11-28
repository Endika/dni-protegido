import { ca } from './ca';
import { es, type MessageKey } from './es';
import { eu } from './eu';
import { gl } from './gl';

export type { MessageKey } from './es';
export type Lang = 'es' | 'eu' | 'ca' | 'gl';
export type Vars = Record<string, string | number>;

export const LANGS: readonly Lang[] = ['es', 'eu', 'ca', 'gl'];

const catalogs: Record<Lang, Record<string, string>> = { es, eu, ca, gl };
const STORAGE_KEY = 'lang';

const isLang = (value: unknown): value is Lang => LANGS.includes(value as Lang);

export function resolveLang(
  stored: string | null,
  browser: string | undefined,
): Lang {
  if (isLang(stored)) return stored;
  const prefix = browser?.slice(0, 2).toLowerCase();
  return isLang(prefix) ? prefix : 'es';
}

export function translate(
  lang: Lang,
  key: MessageKey,
  vars?: Vars,
  catalog: Record<string, string> = catalogs[lang],
): string {
  const template = catalog[key] ?? es[key];
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in vars ? String(vars[name]) : match,
  );
}

function readStored(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

let current: Lang | undefined;

export function getLang(): Lang {
  current ??= resolveLang(
    readStored(),
    typeof navigator === 'undefined' ? undefined : navigator.language,
  );
  return current;
}

export function setLang(lang: Lang): void {
  current = lang;
  try {
    localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    // Storage can be blocked; the choice then lasts for this visit only.
  }
  if (typeof document !== 'undefined') document.documentElement.lang = lang;
}

export function t(key: MessageKey, vars?: Vars): string {
  return translate(getLang(), key, vars);
}
