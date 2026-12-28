/** Settings: loads the saved state and lays out each section. */

import { el, render } from '../lib/dom';
import { topbar } from '../components/chrome';
import { errorCard } from '../components/errorCard';
import { pageFooter } from '../components/footer';
import { clearModelField } from './settingsModels';
import { send } from '../lib/messaging';
import { navigate, navEpoch, onLeave, type AppContext } from '../router';
import { countryField, languageField, lengthField, profileField, themeField } from './settingsPrefs';
import { customFeedsSection, deepSummariesRow, honestSecurityNote, sourceHealthSection, usageSection } from './settingsExtras';
import { briefingRow, digestRow, followedTopicsField, mutedFields, ratingsSection } from './settingsAlerts';
import { providerSection } from './settingsProvider';

export function renderSettings(root: HTMLElement, ctx: AppContext): void {
  const content = el('div', { class: 'content' });
  render(root, topbar('Settings', 'settings'), content);
  // Drop the module-level reference to this screen's model field on leave so a
  // late listModels response can't write into detached nodes (and the nodes GC).
  onLeave(() => { clearModelField(); });
  void load(content, ctx);
}

const heading = (text: string): HTMLElement => el('h2', { class: 'section-h' }, [text]);

async function load(content: HTMLElement, ctx: AppContext): Promise<void> {
  const e = navEpoch();
  const [provRes, prefsRes] = await Promise.all([
    send({ type: 'settings/getProvider' }),
    send({ type: 'settings/getPrefs' }),
  ]);
  if (navEpoch() !== e) return;
  if (!prefsRes.ok) {
    render(content, errorCard(prefsRes.error, { onRetry: () => void load(content, ctx) }));
    return;
  }
  const prefs = prefsRes.value;
  render(
    content,
    heading('AI Provider'),
    providerSection(provRes.ok ? provRes.value : null, ctx),
    usageSection(prefs),
    heading('Summaries'),
    lengthField(prefs),
    profileField(prefs),
    languageField(prefs),
    deepSummariesRow(),
    ratingsSection(),
    heading('Topics and alerts'),
    followedTopicsField(prefs),
    digestRow(prefs),
    briefingRow(prefs),
    heading('Hidden from your news'),
    mutedFields(prefs),
    heading('Feed and display'),
    countryField(prefs, ctx),
    themeField(prefs),
    heading('Sources'),
    el('div', { class: 'field' }, [
      el('button', { class: 'act-btn wide', onClick: () => navigate({ view: 'setup' }) }, ['Suggest sources from my topics']),
    ]),
    customFeedsSection(),
    sourceHealthSection(),
    honestSecurityNote(),
    pageFooter(),
  );
}
