/** Preference fields for the Settings screen (split out of settings.ts for size). */

import { el } from '../lib/dom';
import { COUNTRIES, SUMMARY_LENGTHS } from '../lib/catalog';
import { applyTheme } from '../lib/theme';
import { send } from '../lib/messaging';
import type { AppContext } from '../router';
import type { CountryCode, Preferences, SummaryType } from '../../shared/contracts';

export function countryField(prefs: Preferences, ctx: AppContext): HTMLElement {
  const options = COUNTRIES.map((c) => el('option', { value: c.code }, [c.name]));
  const select = el('select', { class: 'select', 'aria-label': 'Default country' }, options);
  select.value = prefs.country;
  select.addEventListener('change', () => {
    const next: Preferences = { ...prefs, country: select.value as CountryCode };
    ctx.country = next.country;
    void send({ type: 'settings/setPrefs', prefs: next });
  });
  return el('div', { class: 'field' }, [el('label', {}, ['Default country']), select]);
}

export function lengthField(prefs: Preferences): HTMLElement {
  const options = SUMMARY_LENGTHS.map((s) => el('option', { value: s.type }, [s.label]));
  const select = el('select', { class: 'select', 'aria-label': 'Default summary length' }, options);
  select.value = prefs.defaultSummaryType;
  select.addEventListener('change', () => {
    void send({ type: 'settings/setPrefs', prefs: { ...prefs, defaultSummaryType: select.value as SummaryType } });
  });
  return el('div', { class: 'field' }, [el('label', {}, ['Default summary length']), select]);
}

/** Output language for AI summaries/overviews; 'auto' = English. */
const LANGUAGES: readonly { id: string; label: string }[] = [
  { id: 'auto', label: 'English (default)' },
  { id: 'Hindi', label: 'Hindi' },
  { id: 'Tamil', label: 'Tamil' },
  { id: 'Bengali', label: 'Bengali' },
  { id: 'Arabic', label: 'Arabic' },
  { id: 'German', label: 'German' },
  { id: 'French', label: 'French' },
  { id: 'Spanish', label: 'Spanish' },
  { id: 'Portuguese', label: 'Portuguese' },
  { id: 'Japanese', label: 'Japanese' },
  { id: 'Simplified Chinese', label: 'Chinese (Simplified)' },
];

export function languageField(prefs: Preferences): HTMLElement {
  const options = LANGUAGES.map((l) => el('option', { value: l.id }, [l.label]));
  const select = el('select', { class: 'select', 'aria-label': 'AI output language' }, options);
  select.value = LANGUAGES.some((l) => l.id === prefs.summaryLanguage) ? prefs.summaryLanguage : 'auto';
  select.addEventListener('change', () => {
    void send({ type: 'settings/setPrefs', prefs: { ...prefs, summaryLanguage: select.value } });
  });
  return el('div', { class: 'field' }, [
    el('label', {}, ['AI output language']),
    select,
    el('div', { class: 'hint', style: 'margin-top:6px;' }, ['Summaries and overviews are written in this language. Headlines stay as published.']),
  ]);
}

const THEME_ORDER: readonly Preferences['theme'][] = ['auto', 'light', 'dark'];
const THEME_LABEL: Record<Preferences['theme'], string> = { auto: 'Auto (system)', light: 'Light', dark: 'Dark' };

export function themeRow(prefs: Preferences): HTMLElement {
  const label = el('span', { class: 'hint', style: 'margin:0;' }, [THEME_LABEL[prefs.theme]]);
  const toggle = el('button', {
    class: prefs.theme === 'dark' ? 'toggle' : 'toggle off',
    'aria-label': `Dark mode: ${THEME_LABEL[prefs.theme]}`,
    onClick: () => {
      const idx = THEME_ORDER.indexOf(prefs.theme);
      const next = THEME_ORDER[(idx + 1) % THEME_ORDER.length] ?? 'auto';
      prefs = { ...prefs, theme: next };
      applyTheme(next);
      label.textContent = THEME_LABEL[next];
      toggle.className = next === 'dark' ? 'toggle' : 'toggle off';
      toggle.setAttribute('aria-label', `Dark mode: ${THEME_LABEL[next]}`);
      void send({ type: 'settings/setPrefs', prefs });
    },
  });
  return el('div', { class: 'pref-row' }, [
    'Dark mode',
    el('div', { style: 'display:flex; align-items:center; gap:8px;' }, [label, toggle]),
  ]);
}
