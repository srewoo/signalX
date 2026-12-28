/**
 * AI provider section of Settings: provider choice, key entry and test, model,
 * key storage and removal. It redraws inside its own host, so the preference
 * controls around it keep what the reader just changed.
 */

import { el, render } from '../lib/dom';
import { icon } from '../lib/icons';
import { PROVIDERS, defaultModel, provider as providerInfo } from '../lib/catalog';
import { modelField, persistIfVerified, refreshModels } from './settingsModels';
import { send } from '../lib/messaging';
import { onLeave, type AppContext } from '../router';
import { keyStorageRow } from './settingsExtras';
import { isKeylessProvider } from '../../shared/contracts';
import type { KeyStorage, NanoAvailability, ProviderId, ProviderPublic, ProviderSettings } from '../../shared/contracts';
import { enableNano, fetchNanoAvailability, nanoField } from './settingsNano';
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

function emptyDraft(): Draft {
  return {
    provider: 'anthropic', apiKey: '', model: defaultModel('anthropic'), keyState: 'unknown', hasKey: false,
    modelSeq: 0, keyStorage: 'persistent', nanoAvailability: 'unavailable',
  };
}

export function providerSection(existing: ProviderPublic | null, ctx: AppContext): HTMLElement {
  const host = el('div', {});
  const draft: Draft = existing
    ? { ...emptyDraft(), provider: existing.provider, model: existing.model, keyState: 'valid', hasKey: existing.hasKey, keyStorage: existing.keyStorage }
    : emptyDraft();
  draw(host, ctx, draft);
  // The background lists models with the stored key; the panel never holds it.
  if (existing?.hasKey) void refreshModels(draft);
  if (draft.provider === 'nano') void refreshNano(host, ctx, draft);
  return host;
}

function draw(host: HTMLElement, ctx: AppContext, draft: Draft): void {
  render(
    host,
    providerGrid(host, ctx, draft),
    keyField(host, ctx, draft),
    ctx.providerId === draft.provider ? removeRow(host, ctx, draft) : null,
    modelField(draft),
    isKeylessProvider(draft.provider) ? null : keyStorageRow(draft.keyStorage, (k) => {
      draft.keyStorage = k;
      persistIfVerified(draft);
      draw(host, ctx, draft);
    }),
  );
}

/** Remove the saved provider. Asks once, because a key cannot be read back. */
function removeRow(host: HTMLElement, ctx: AppContext, draft: Draft): HTMLElement {
  const keyless = isKeylessProvider(draft.provider);
  const label = keyless ? 'Turn off AI' : 'Remove key';
  const row = el('div', { class: 'field' });
  const ask = el('button', { class: 'act-btn wide', onClick: () => {
    const cancel = el('button', { class: 'act-btn', onClick: () => { render(row, ask); ask.focus(); } }, ['Cancel']);
    render(
      row,
      el('p', { class: 'hint', role: 'alert' }, [keyless
        ? 'Turn off AI? Headlines and search keep working.'
        : 'Delete your key from this device? SignalX cannot show it again. Headlines and search keep working.']),
      el('div', { class: 'actions-row' }, [
        cancel,
        el('button', { class: 'act-btn danger', onClick: () => void remove(row) }, [label]),
      ]),
    );
    cancel.focus();
  } }, [label]);

  const remove = async (target: HTMLElement): Promise<void> => {
    const res = await send({ type: 'settings/removeProvider' });
    if (!res.ok) {
      render(target, el('p', { class: 'key-status bad', role: 'alert' }, [res.error.message]), ask);
      return;
    }
    ctx.hasProvider = false;
    ctx.providerId = null;
    resetNanoBanner();
    // Keep modelSeq moving so a late model list for the old provider is dropped.
    Object.assign(draft, emptyDraft(), { modelSeq: draft.modelSeq + 1 });
    draw(host, ctx, draft);
  };
  render(row, ask);
  return row;
}

/** Where to get a key, for readers who have never made one. */
function keyHelp(id: ProviderId): HTMLElement {
  const info = providerInfo(id);
  return el('div', { class: 'hint' }, [
    'No key yet? ',
    el('button', { class: 'text-link', onClick: () => {
      void send({ type: 'tabs/openSources', urls: [info.keyUrl] });
    } }, [`Open the ${info.name} key page`]),
    `, sign in, create a key and paste it here. ${info.keyNote}`,
  ]);
}

function providerGrid(host: HTMLElement, ctx: AppContext, draft: Draft): HTMLElement {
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
        draw(host, ctx, draft);
        // Trigger point (c): provider changed — local providers are keyless and
        // can list their models immediately; others need a key first.
        if (isKeylessProvider(p.id) || draft.apiKey.length > 0) void refreshModels(draft);
        if (p.id === 'nano') void refreshNano(host, ctx, draft);
      },
    }, [p.name]),
  );
  return el('div', { class: 'provider-grid', role: 'group', 'aria-label': 'AI provider' }, cells);
}

function keyField(host: HTMLElement, ctx: AppContext, draft: Draft): HTMLElement {
  // Chrome's built-in AI needs no key: readiness is a model-download state, not
  // a credential, so it gets its own card.
  if (draft.provider === 'nano') {
    return nanoField(draft.nanoAvailability, () => {
      draft.nanoAvailability = 'available';
      void persistNano(host, ctx, draft);
    });
  }
  // Ollama runs locally and needs no key — show a connect action instead.
  if (draft.provider === 'ollama') {
    return ollamaField(host, ctx, draft);
  }
  let status = statusEl(draft);
  const test = el('button', { class: 'act-btn', disabled: !draft.apiKey, onClick: () => void runTest(host, ctx, draft) }, ['Test key']);
  // Listing models only needs a readable key, not a verified one — so the
  // dropdown fills as soon as one is pasted, without waiting for "Test key".
  // Debounced so a keystroke-by-keystroke paste doesn't fire a request per char.
  let listTimer: ReturnType<typeof setTimeout> | undefined;
  onLeave(() => clearTimeout(listTimer));
  const input = el('input', {
    class: 'input', type: 'password', value: draft.apiKey,
    placeholder: draft.hasKey ? 'Key saved. Paste a new one to replace it' : 'Paste your API key',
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
    keyHelp(draft.provider),
    input,
    el('div', { class: 'actions-row' }, [test]),
    status,
  ]);
}

function ollamaField(host: HTMLElement, ctx: AppContext, draft: Draft): HTMLElement {
  const test = el('button', { class: 'act-btn', onClick: () => void runTest(host, ctx, draft) }, ['Test connection']);
  return el('div', { class: 'field' }, [
    el('label', {}, ['Ollama on this computer']),
    el('div', { class: 'hint' }, ['No key needed. SignalX connects to localhost:11434. Install Ollama from ollama.com and pull a model first.']),
    el('div', { class: 'actions-row' }, [test]),
    statusEl(draft),
  ]);
}

function statusEl(draft: Draft): HTMLElement {
  const local = draft.provider === 'ollama';
  if (draft.keyState === 'valid') {
    return el('div', { class: 'key-status' }, [icon('check', 16), el('span', {}, [local ? 'Connected' : 'Key works. Stored encrypted on this device'])]);
  }
  if (draft.keyState === 'invalid') {
    return el('div', { class: 'key-status bad', role: 'alert' }, [icon('x', 16), el('span', {}, [
      local ? 'No answer from Ollama. Check that it is running, then test again.' : 'Key did not work. Check it, then test again.',
    ])]);
  }
  if (draft.keyState === 'testing') return el('div', { class: 'key-status pending', role: 'status' }, ['Testing…']);
  return el('div', { class: 'key-status pending' }, ['Not verified yet']);
}

async function runTest(host: HTMLElement, ctx: AppContext, draft: Draft): Promise<void> {
  draft.keyState = 'testing';
  draw(host, ctx, draft);
  const settings: ProviderSettings = { provider: draft.provider, apiKey: draft.apiKey, model: draft.model, keyStorage: draft.keyStorage };
  const res = await send({ type: 'settings/testKey', settings });
  if (res.ok && res.value.valid) {
    draft.keyState = 'valid';
    draft.hasKey = true;
    await send({ type: 'settings/setProvider', settings });
    ctx.hasProvider = true;
    ctx.providerId = draft.provider;
    resetNanoBanner();
    draw(host, ctx, draft);
    // Trigger point (a): key just verified → populate the live model list.
    void refreshModels(draft);
    return;
  }
  draft.keyState = 'invalid';
  draw(host, ctx, draft);
}

/**
 * Probe the on-device model and redraw. A model that is already downloaded
 * makes the provider immediately usable, so it is persisted straight away —
 * there is no key for the user to enter or verify.
 */
async function refreshNano(host: HTMLElement, ctx: AppContext, draft: Draft): Promise<void> {
  const availability = await fetchNanoAvailability();
  if (draft.provider !== 'nano') return; // user switched away while probing
  draft.nanoAvailability = availability;
  if (availability === 'available') {
    await persistNano(host, ctx, draft);
    return;
  }
  draft.keyState = 'unknown';
  draw(host, ctx, draft);
}

/**
 * Chrome's built-in AI has no key to verify — once the model reports 'available'
 * the provider is usable, so persist it and mark the config verified.
 */
async function persistNano(host: HTMLElement, ctx: AppContext, draft: Draft): Promise<void> {
  if (!await enableNano(ctx)) return;
  draft.keyState = 'valid';
  draw(host, ctx, draft);
}
