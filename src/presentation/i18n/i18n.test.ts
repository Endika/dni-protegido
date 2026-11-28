import { describe, expect, it } from 'vitest';
import { ca } from './ca';
import { es } from './es';
import { eu } from './eu';
import { gl } from './gl';
import { LANGS, resolveLang, translate } from './index';

const locales = { eu, ca, gl };

describe('locales', () => {
  it('keeps the product name untranslated', () => {
    for (const messages of Object.values(locales))
      expect(messages['brand.name']).toBe(es['brand.name']);
  });

  for (const [name, messages] of Object.entries(locales)) {
    it(`${name} has exactly the keys of es`, () => {
      expect(Object.keys(messages).sort()).toEqual(Object.keys(es).sort());
    });

    it(`${name} has no empty message`, () => {
      for (const value of Object.values(messages)) {
        expect(value.trim()).not.toBe('');
      }
    });
  }
});

describe('translate', () => {
  it('returns the message of the requested language', () => {
    expect(translate('eu', 'home.title')).toBe(eu['home.title']);
  });

  it('interpolates variables', () => {
    expect(translate('es', 'step.progress', { n: 2, total: 4 })).toBe(
      'Paso 2 de 4',
    );
  });

  it('falls back to es when a message is missing', () => {
    const partial = { ...ca } as Record<string, string>;
    delete partial['home.title'];
    expect(translate('ca', 'home.title', undefined, partial)).toBe(
      es['home.title'],
    );
  });
});

describe('resolveLang', () => {
  it('accepts a supported stored value', () => {
    expect(resolveLang('gl', 'es-ES')).toBe('gl');
  });

  it('ignores an unsupported stored value and uses the browser language', () => {
    expect(resolveLang('xx', 'ca-ES')).toBe('ca');
  });

  it('defaults to es', () => {
    expect(resolveLang(null, 'fr-FR')).toBe('es');
    expect(resolveLang(null, undefined)).toBe('es');
  });

  it('lists the four languages', () => {
    expect(LANGS).toEqual(['es', 'eu', 'ca', 'gl']);
  });
});
