/**
 * Settings / BYOK (prototype screen 11): provider grid, API key input with
 * "Test key" + verified status, per-provider model select, country select,
 * default summary length, dark-mode toggle (auto/light/dark), security note.
 */

import { el, render } from '../lib/dom';
import { icon } from '../lib/icons';
import { backbar } from '../components/chrome';
import { errorCard } from '../components/errorCard';
import { pageFooter } from '../components/footer';
import { PROVIDERS, defaultModel } from '../lib/catalog';
import { clearModelField, modelField, persistIfVerified, refreshModels } from './settingsModels';
import { send } from '../lib/messaging';
import { navigate, onLeave, type AppContext } from '../router';
import { countryField, languageField, lengthField, profileField, themeRow } from './settingsPrefs';
import {
  customFeedsSection,
  deepSummariesRow,
  digestRow,
  honestSecurityNote,
  keyStorageRow,
  sourceHealthSection,
  usageSection,
} from './settingsExtras';
import { isKeylessProvider } from '../../shared/contracts';
import type { KeyStorage, NanoAvailability, Preferences, ProviderId, ProviderSettings } from '../../shared/contracts';
import { fetchNanoAvailability, nanoField } from './settingsNano';
import { resetNanoBanner } from '../components/nanoBanner';

/** Below this a paste is still in progress; not worth a /models round trip. */
const MIN_KEY_LENGTH = 20;
const KEY_DEBOUNCE_MS = 600;

export interface Draft {
  provider: ProviderId;
  apiKey: string;
  model: string;
  keyState: 'unknown' | 'testing' | 'valid' | 'invalid';
  /**
   * Whether a key is already stored in the background for this provider. The
   * panel never receives the key itself; with hasKey we can list models /
   * persist model changes (background supplies the stored key) and show the
   * "verified" state without holding the secret. Reset to false on provider switch.
   */
  hasKey: boolean;
  /** Monotonic token to discard stale listModels responses across provider switches. */
  modelSeq: number;
  /** Readiness of Chrome's built-in model; only meaningful when provider is 'nano'. */
  nanoAvailability: NanoAvailability;
  keyStorage: KeyStorage;
}

export function renderSettings(root: HTMLElement, ctx: AppContext): void {
  const content = el('div', { class: 'content' });
  const bar = backbar('Back', () => navigate({ view: 'feed' }));
  bar.appendChild(el('div', { class: 'title', style: 'font-size:14px;' }, ['Settings']));
  render(root, bar, content);
  // Drop the module-level reference to this screen's model field on leave so a
  // late listModels response can't write into detached nodes (and the nodes GC).
  onLeave(() => { clearModelField(); });
  void load(content, ctx);
}

async function load(content: HTMLElement, ctx: AppContext): Promise<void> {
  const [provRes, prefsRes] = await Promise.all([
    send({ type: 'settings/getProvider' }),
    send({ type: 'settings/getPrefs' }),
  ]);
  if (!prefsRes.ok) {
    render(content, errorCard(prefsRes.error, { onRetry: () => void load(content, ctx) }));
    return;
  }
  const existing = provRes.ok ? provRes.value : null;
  const draft: Draft = existing
    ? { provider: existing.provider, apiKey: '', model: existing.model, keyState: 'valid', hasKey: existing.hasKey, modelSeq: 0, keyStorage: existing.keyStorage, nanoAvailability: 'unavailable' }
    : { provider: 'anthropic', apiKey: '', model: defaultModel('anthropic'), keyState: 'unknown', hasKey: false, modelSeq: 0, keyStorage: 'persistent', nanoAvailability: 'unavailable' };
  draw(content, ctx, prefsRes.value, draft);
  // Trigger point (b): a verified provider config exists on load → fetch live
  // models using the stored key (resolved server-side; panel holds no key).
  if (existing && existing.hasKey) void refreshModels(draft);
  if (draft.provider === 'nano') void refreshNano(content, ctx, prefsRes.value, draft);
}

function draw(content: HTMLElement, ctx: AppContext, prefs: Preferences, draft: Draft): void {
  render(
    content,
    el('div', { class: 'section-h' }, ['AI Provider']),
    providerGrid(content, ctx, prefs, draft),
    keyField(content, ctx, prefs, draft),
    modelField(draft),
    keyStorageRow(draft.keyStorage, (k) => {
      draft.keyStorage = k;
      persistIfVerified(draft);
      draw(content, ctx, prefs, draft);
    }),
    usageSection(prefs),
    el('div', { class: 'section-h', style: 'margin-top:18px;' }, ['Preferences']),
    countryField(prefs, ctx),
    lengthField(prefs),
    profileField(prefs),
    languageField(prefs),
    themeRow(prefs),
    deepSummariesRow(),
    digestRow(prefs),
    el('div', { class: 'section-h', style: 'margin-top:18px;' }, ['Sources']),
    el('button', { class: 'act-btn', style: 'width:100%; margin-bottom:10px;', onClick: () => navigate({ view: 'setup' }) }, ['Personalize: recommend sources & topics']),
    customFeedsSection(),
    sourceHealthSection(),
    honestSecurityNote(),
    pageFooter(),
  );
}

function providerGrid(content: HTMLElement, ctx: AppContext, prefs: Preferences, draft: Draft): HTMLElement {
  const cells = PROVIDERS.map((p) =>
    el('button', {
      class: p.id === draft.provider ? 'provider on' : 'provider',
      'aria-pressed': p.id === draft.provider,
      onClick: () => {
        draft.provider = p.id;
        draft.model = defaultModel(p.id);
        draft.keyState = 'unknown';
        // A different provider needs its own key; the stored one doesn't apply.
        draft.hasKey = false;
        draft.apiKey = '';
        // Invalidate any in-flight model fetch for the previous provider.
        draft.modelSeq += 1;
        draw(content, ctx, prefs, draft);
        // Trigger point (c): provider changed — local providers are keyless and
        // can list their models immediately; others need a key first.
        if (isKeylessProvider(p.id) || draft.apiKey.length > 0) void refreshModels(draft);
        if (p.id === 'nano') void refreshNano(content, ctx, prefs, draft);
      },
    }, [p.name]),
  );
  return el('div', { class: 'provider-grid', style: 'margin-bottom:14px;' }, cells);
}

function keyField(content: HTMLElement, ctx: AppContext, prefs: Preferences, draft: Draft): HTMLElement {
  // Chrome's built-in AI needs no key: readiness is a model-download state, not
  // a credential, so it gets its own card.
  if (draft.provider === 'nano') {
    return nanoField(draft.nanoAvailability, () => {
      draft.nanoAvailability = 'available';
      void persistNano(content, ctx, prefs, draft);
    });
  }
  // Ollama runs locally and needs no key — show a connect action instead.
  if (draft.provider === 'ollama') {
    const test = el('button', { class: 'act-btn', onClick: () => void runTest(content, ctx, prefs, draft) }, ['Test connection']);
    return el('div', { class: 'field' }, [
      el('label', {}, ['API Key']),
      el('div', { class: 'hint' }, ['No key needed — talks to Ollama on localhost:11434. Install from ollama.com and pull a model first.']),
      el('div', { class: 'actions-row', style: 'margin-top:8px;' }, [test]),
      statusEl(draft),
    ]);
  }
  let status = statusEl(draft);
  const test = el('button', { class: 'act-btn', disabled: !draft.apiKey, onClick: () => void runTest(content, ctx, prefs, draft) }, ['Test key']);
  // Listing models only needs a readable key, not a verified one — so the
  // dropdown fills as soon as one is pasted, without waiting for "Test key".
  // Debounced so a keystroke-by-keystroke paste doesn't fire a request per char.
  let listTimer: ReturnType<typeof setTimeout> | undefined;
  onLeave(() => clearTimeout(listTimer));
  const input = el('input', {
    class: 'input', type: 'password', value: draft.apiKey,
    placeholder: draft.hasKey ? 'Key saved — paste a new key to replace' : 'Paste your API key',
    'aria-label': 'API key',
    onInput: (e) => {
      draft.apiKey = (e.currentTarget as HTMLInputElement).value;
      draft.keyState = 'unknown';
      // Keep the Test button's enabled state in sync with the typed key —
      // it was previously frozen at initial-render time (dead button bug).
      test.disabled = draft.apiKey.length === 0;
      const next = statusEl(draft);
      status.replaceWith(next);
      status = next;
      clearTimeout(listTimer);
      if (draft.apiKey.length >= MIN_KEY_LENGTH) {
        listTimer = setTimeout(() => void refreshModels(draft), KEY_DEBOUNCE_MS);
      }
    },
  });

  return el('div', { class: 'field' }, [
    el('label', {}, ['API Key']),
    input,
    el('div', { class: 'actions-row', style: 'margin-top:8px;' }, [test]),
    status,
  ]);
}

function statusEl(draft: Draft): HTMLElement {
  if (draft.keyState === 'valid') return el('div', { class: 'key-status' }, [icon('check', 14), el('span', {}, ['Key verified · stored locally, encrypted'])]);
  if (draft.keyState === 'invalid') return el('div', { class: 'key-status bad' }, [icon('x', 14), el('span', {}, ['Key rejected — check and try again'])]);
  if (draft.keyState === 'testing') return el('div', { class: 'key-status pending' }, ['Testing…']);
  return el('div', { class: 'key-status pending' }, ['Not verified yet']);
}

async function runTest(content: HTMLElement, ctx: AppContext, prefs: Preferences, draft: Draft): Promise<void> {
  draft.keyState = 'testing';
  draw(content, ctx, prefs, draft);
  const settings: ProviderSettings = { provider: draft.provider, apiKey: draft.apiKey, model: draft.model, keyStorage: draft.keyStorage };
  const res = await send({ type: 'settings/testKey', settings });
  if (res.ok && res.value.valid) {
    draft.keyState = 'valid';
    draft.hasKey = true;
    await send({ type: 'settings/setProvider', settings });
    ctx.hasProvider = true;
    ctx.providerId = draft.provider;
    resetNanoBanner();
    draw(content, ctx, prefs, draft);
    // Trigger point (a): key just verified → populate the live model list.
    void refreshModels(draft);
    return;
  }
  draft.keyState = 'invalid';
  draw(content, ctx, prefs, draft);
}

/**
 * Probe the on-device model and redraw. A model that is already downloaded
 * makes the provider immediately usable, so it is persisted straight away —
 * there is no key for the user to enter or verify.
 */
async function refreshNano(content: HTMLElement, ctx: AppContext, prefs: Preferences, draft: Draft): Promise<void> {
  const availability = await fetchNanoAvailability();
  if (draft.provider !== 'nano') return; // user switched away while probing
  draft.nanoAvailability = availability;
  if (availability === 'available') {
    await persistNano(content, ctx, prefs, draft);
    return;
  }
  draft.keyState = 'unknown';
  draw(content, ctx, prefs, draft);
}

/**
 * Chrome's built-in AI has no key to verify — once the model reports 'available'
 * the provider is usable, so persist it and mark the config verified.
 */
async function persistNano(content: HTMLElement, ctx: AppContext, prefs: Preferences, draft: Draft): Promise<void> {
  const settings: ProviderSettings = { provider: 'nano', apiKey: '', model: draft.model, keyStorage: draft.keyStorage };
  await send({ type: 'settings/setProvider', settings });
  draft.keyState = 'valid';
  ctx.hasProvider = true;
  ctx.providerId = 'nano';
  resetNanoBanner();
  draw(content, ctx, prefs, draft);
}

