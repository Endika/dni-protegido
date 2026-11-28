import { t } from '../i18n';
import { el } from './dom';

export function stepHeader(n: number, total: number, title: string) {
  const header = el('div', 'step-header');
  const bars = el('div', 'step-bars');
  bars.setAttribute('aria-hidden', 'true');
  for (let i = 1; i <= total; i++) {
    bars.append(el('i', i <= n ? 'on' : ''));
  }
  header.append(
    bars,
    el('p', 'step-count', t('step.progress', { n, total })),
    el('h1', 'step-title', title),
  );
  return header;
}

export function primaryButton(label: string, onClick?: () => void) {
  const button = el('button', 'btn btn-primary', label);
  button.type = 'button';
  if (onClick) button.addEventListener('click', onClick);
  return button;
}

export function card() {
  return el('div', 'card');
}

export type BwMode = 'bw' | 'color';

export function toggleBwColor(mode: BwMode, onChange: (mode: BwMode) => void) {
  const wrap = el('div', 'bw');
  const group = el('div', 'bw-switch');
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', t('bw.label'));
  const options: readonly [BwMode, string][] = [
    ['bw', t('bw.bw')],
    ['color', t('bw.color')],
  ];
  for (const [value, label] of options) {
    const button = el('button', value === mode ? 'on' : '', label);
    button.type = 'button';
    button.setAttribute('aria-pressed', String(value === mode));
    button.addEventListener('click', () => onChange(value));
    group.append(button);
  }
  wrap.append(group, el('p', 'bw-hint', t('bw.warning')));
  return wrap;
}

export interface ZoneBox {
  label: string;
  covered: boolean;
}

export function zoneTag(box: ZoneBox, onToggle?: (covered: boolean) => void) {
  const tag = el('button', box.covered ? 'zone-tag' : 'zone-tag off');
  tag.type = 'button';
  tag.setAttribute('aria-pressed', String(box.covered));
  tag.append(el('span', 'zone-swatch'), box.label);
  if (onToggle) tag.addEventListener('click', () => onToggle(!box.covered));
  return tag;
}

export function secondaryButton(label: string, onClick?: () => void) {
  const button = el('button', 'btn btn-secondary', label);
  button.type = 'button';
  if (onClick) button.addEventListener('click', onClick);
  return button;
}
