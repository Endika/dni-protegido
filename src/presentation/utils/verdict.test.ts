import { describe, expect, it } from 'vitest';
import type { CheckResult } from '../../application/check-copy';
import type { RegistryEntry } from '../../application/ports';
import { translate } from '../i18n';
import { describeCheck } from './verdict';

const say = (
  key: Parameters<typeof translate>[1],
  vars?: Record<string, string>,
) => translate('es', key, vars);

const entry: RegistryEntry = {
  code: 5,
  purpose: 'Alquiler',
  recipient: 'Inmobiliaria Sol',
  date: '2026-11-26',
  sides: 'both',
};

const result = (p: Partial<CheckResult>): CheckResult => ({
  verdict: 'no-seal',
  code: null,
  entry: null,
  ...p,
});

describe('describeCheck', () => {
  it('names the recipient for an intact copy', () => {
    const v = describeCheck(
      result({ verdict: 'intact-yours', code: 5, entry }),
      say,
    );
    expect(v.tone).toBe('ok');
    expect(v.title).toMatch(/intacta y tuya/i);
    expect(v.body).toBe(
      'Lleva tu sello y no hemos encontrado cambios desde que la hiciste.',
    );
    expect(v.lines).toEqual([
      'Esta copia se la diste a Inmobiliaria Sol para Alquiler el 26/11/2026',
    ]);
  });

  it('uses the alert tone for an altered copy', () => {
    const v = describeCheck(
      result({ verdict: 'yours-altered', code: 5, entry }),
      say,
    );
    expect(v.tone).toBe('alert');
    expect(v.title).toMatch(/alterada/i);
    expect(v.body).toMatch(
      /^La hizo este móvil, pero la imagen ya no es igual/,
    );
  });

  it('says nothing about a code behind a forged seal', () => {
    const v = describeCheck(
      result({ verdict: 'invalid-signature', code: 5 }),
      say,
    );
    expect(v.tone).toBe('neutral');
    expect(v.title).toBe('Este sello no lo hizo este móvil');
    expect(v.body).toMatch(/^El sello no coincide con la clave de este móvil/);
    expect(v.code).toBeUndefined();
    expect(v.lines).toEqual([]);
  });

  it('shows the recipient when only the hidden code was found', () => {
    const v = describeCheck(result({ code: 5, entry }), say);
    expect(v.tone).toBe('neutral');
    expect(v.title).toMatch(/sin sello/i);
    expect(v.body).toMatch(/^No hemos encontrado sello\./);
    expect(v.lines).toHaveLength(2);
    expect(v.lines[0]).toBe('Hemos encontrado un código oculto en la imagen.');
    expect(v.lines[1]).toMatch(/^Esta copia se la diste a/);
  });

  it('admits when the code is not in the registry', () => {
    const v = describeCheck(result({ code: 5 }), say);
    expect(v.lines.at(-1)).toMatch(/no está en tu registro/);
  });

  it('has no lines when nothing was found', () => {
    expect(describeCheck(result({}), say).lines).toEqual([]);
  });
});
