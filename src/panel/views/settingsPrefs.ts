/** Preference fields for the Settings screen (split out of settings.ts for size). */

import { el } from '../lib/dom';
import { COUNTRIES, PROFILE_OPTIONS, SUMMARY_LENGTHS } from '../lib/catalog';
import { segmented } from '../components/controls';
import { applyTheme } from '../lib/theme';
import { send } from '../lib/messaging';
import type { AppContext } from '../router';
import type { CountryCode, Preferences, ProfileId, SummaryType } from '../../shared/contracts';

interface SelectSpec {
  readonly label: string;
  readonly options: readonly { readonly value: string; readonly label: string }[];
  readonly value: string;
  readonly patch: (value: string) => Partial<Preferences>;
  readonly hint?: string;
}

function selectField(spec: SelectSpec): HTMLElement {
  const select = el('select', { class: 'select', 'aria-label': spec.label },
    spec.options.map((o) => el('option', { value: o.value }, [o.label])));
  select.value = spec.value;
  select.addEventListener('change', () => {
    void send({ type: 'settings/patchPrefs', patch: spec.patch(select.value) });
  });
  return el('div', { class: 'field' }, [
    el('label', {}, [spec.label]),
    select,
    spec.hint ? el('div', { class: 'hint' }, [spec.hint]) : null,
  ]);
}

export function countryField(prefs: Preferences, ctx: AppContext): HTMLElement {
  return selectField({
    label: 'Country',
    options: COUNTRIES.map((c) => ({ value: c.code, label: c.name })),
    value: prefs.country,
    patch: (value) => {
      ctx.country = value as CountryCode;
      return { country: ctx.country };
    },
  });
}

export function lengthField(prefs: Preferences): HTMLElement {
  return selectField({
    label: 'Default summary length',
    options: SUMMARY_LENGTHS.map((s) => ({ value: s.type, label: s.label })),
    value: prefs.defaultSummaryType,
    patch: (value) => ({ defaultSummaryType: value as SummaryType }),
  });
}

export function profileField(prefs: Preferences): HTMLElement {
  return selectField({
    label: 'Summary profile',
    options: PROFILE_OPTIONS.map((p) => ({ value: p.id, label: p.label })),
    value: prefs.summaryProfile,
    patch: (value) => ({ summaryProfile: value as ProfileId | 'auto' }),
    hint: 'Shapes what each summary focuses on and how importance is scored. Auto picks tech, finance, engineering or general per story.',
  });
}

/** Output language for AI summaries/overviews; 'auto' = English. */
const LANGUAGES: readonly { value: string; label: string }[] = [
  { value: 'auto', label: 'English (default)' },
  { value: 'Hindi', label: 'Hindi' },
  { value: 'Tamil', label: 'Tamil' },
  { value: 'Bengali', label: 'Bengali' },
  { value: 'Arabic', label: 'Arabic' },
  { value: 'German', label: 'German' },
  { value: 'French', label: 'French' },
  { value: 'Spanish', label: 'Spanish' },
  { value: 'Portuguese', label: 'Portuguese' },
  { value: 'Japanese', label: 'Japanese' },
  { value: 'Simplified Chinese', label: 'Chinese (Simplified)' },
];

export function languageField(prefs: Preferences): HTMLElement {
  return selectField({
    label: 'AI output language',
    options: LANGUAGES,
    value: LANGUAGES.some((l) => l.value === prefs.summaryLanguage) ? prefs.summaryLanguage : 'auto',
    patch: (value) => ({ summaryLanguage: value }),
    hint: 'Summaries and overviews are written in this language. Headlines stay as published.',
  });
}

const THEMES: readonly { value: Preferences['theme']; label: string }[] = [
  { value: 'auto', label: 'Match system' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

export function themeField(prefs: Preferences): HTMLElement {
  return el('div', { class: 'field' }, [
    el('label', {}, ['Theme']),
    segmented('Theme', THEMES, prefs.theme, (theme) => {
      applyTheme(theme);
      void send({ type: 'settings/patchPrefs', patch: { theme } });
    }),
  ]);
}
