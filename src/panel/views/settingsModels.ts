/**
 * Model select for the Settings screen: the static catalog, the live
 * /models refresh with stale-response guarding, and the persist-on-change hook.
 * Split out of settings.ts to keep both files inside the 300-line limit.
 */

import { el, render, setText } from '../lib/dom';
import { icon } from '../lib/icons';
import { MODELS, provider as providerInfo } from '../lib/catalog';
import { send } from '../lib/messaging';
import { isKeylessProvider } from '../../shared/contracts';
import type { Draft } from './settings';

type ModelOption = { readonly id: string; readonly label: string };

/**
 * Live handles to the current model field; refreshModels() targets these.
 * `all` is the unfiltered list currently backing the select — the filter box
 * narrows what is rendered without losing what the provider actually returned.
 */
interface ModelFieldHandle {
  readonly select: HTMLSelectElement;
  readonly hint: HTMLElement;
  readonly filter: HTMLInputElement;
  readonly draft: Draft;
  all: readonly ModelOption[];
}
let activeModelField: ModelFieldHandle | null = null;

/** A provider list long enough that scrolling it is worse than typing. */
const FILTER_THRESHOLD = 12;

/** Build an <option> with its value set as a DOM property (dom.el skips option value). */
function modelOption(opt: ModelOption): HTMLOptionElement {
  const node = el('option', {}, [opt.label]);
  node.value = opt.id;
  return node;
}

/**
 * Replace the select's options with `list`, preserving the current selection if
 * still present (else the first). A stored model absent from `list` is injected
 * at the top, labelled "<id> (saved)", so the saved choice never disappears.
 * Returns the model id now selected.
 */
function fillSelect(select: HTMLSelectElement, list: readonly ModelOption[], current: string): string {
  const present = list.some((m) => m.id === current);
  const opts: ModelOption[] = [];
  if (!present && current.length > 0) opts.push({ id: current, label: `${current} (saved)` });
  for (const m of list) opts.push(m);
  render(select, ...opts.map(modelOption));
  const selected = present || current.length === 0 ? current || (list[0]?.id ?? '') : current;
  select.value = selected;
  return select.value;
}

/** Case-insensitive substring match over both the id and the display label. */
function matches(opt: ModelOption, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return opt.id.toLowerCase().includes(q) || opt.label.toLowerCase().includes(q);
}

/**
 * Re-render the select from the handle's full list through the filter box, and
 * show/hide that box based on how long the list is. Keeps the current selection
 * visible even when it doesn't match the query, so filtering can never silently
 * change which model is configured.
 */
function applyFilter(handle: ModelFieldHandle): void {
  const query = handle.filter.value;
  const shown = handle.all.filter((m) => matches(m, query) || m.id === handle.draft.model);
  fillSelect(handle.select, shown, handle.draft.model);
  handle.filter.hidden = handle.all.length < FILTER_THRESHOLD;
}

export function modelField(draft: Draft): HTMLElement {
  const select = el('select', { class: 'select', 'aria-label': 'Model' }, []);
  select.addEventListener('change', () => {
    draft.model = select.value;
    persistIfVerified(draft);
  });

  const hint = el('div', { class: 'hint', style: 'margin-top:6px;' }, []);

  const filter = el('input', {
    class: 'input', type: 'search', placeholder: 'Filter models…',
    'aria-label': 'Filter models',
  });
  filter.hidden = true;

  const refresh = el('button', {
    class: 'fb-btn',
    'aria-label': 'Refresh model list',
    title: 'Refresh model list',
    onClick: () => void refreshModels(draft),
  }, [icon('refresh-cw', 14)]);

  const labelRow = el('div', { style: 'display:flex; align-items:center; justify-content:space-between; margin-bottom:6px;' }, [
    el('label', { style: 'margin:0;' }, ['Model']),
    refresh,
  ]);

  const handle: ModelFieldHandle = { select, hint, filter, draft, all: MODELS[draft.provider] };
  filter.addEventListener('input', () => { applyFilter(handle); });
  activeModelField = handle;
  applyFilter(handle);
  return el('div', { class: 'field' }, [labelRow, filter, select, hint]);
}

/** Auto-save: persist a model change immediately when the key is verified. */
export function persistIfVerified(draft: Draft): void {
  if (draft.keyState !== 'valid') return;
  void send({
    type: 'settings/setProvider',
    settings: { provider: draft.provider, apiKey: draft.apiKey, model: draft.model, keyStorage: draft.keyStorage },
  });
}

/**
 * Fetch the live model list and reconcile the active select. Guards against
 * stale responses: a sequence token captured at call time is compared against
 * the draft's current token (bumped on provider switch) when the response lands.
 */
export async function refreshModels(draft: Draft): Promise<void> {
  const handle = activeModelField;
  // Need either a freshly typed key or a stored key (background supplies it).
  // Local providers are keyless: they can always list their models.
  if (!handle || handle.draft !== draft) return;
  if (!isKeylessProvider(draft.provider) && draft.apiKey.length === 0 && !draft.hasKey) return;

  const seq = (draft.modelSeq += 1);
  setText(handle.hint, 'Loading available models…');

  const res = await send({
    type: 'settings/listModels',
    settings: { provider: draft.provider, apiKey: draft.apiKey, model: draft.model },
  });

  // Discard if the user switched provider (seq bumped) or the field was redrawn.
  if (draft.modelSeq !== seq || activeModelField !== handle) return;

  const providerName = providerInfo(draft.provider).name;
  if (res.ok && res.value.source === 'live') {
    const before = draft.model;
    handle.all = res.value.models;
    applyFilter(handle);
    const now = handle.select.value;
    setText(handle.hint, `${res.value.models.length} models available to this key on ${providerName}`);
    // Auto-correct: the stored model vanished from the live list — persist the
    // new selection so the saved config stays consistent with what's shown.
    if (now !== before) {
      draft.model = now;
      persistIfVerified(draft);
    }
    return;
  }

  // Fallback (or transport error): restore the static catalog defaults.
  handle.all = MODELS[draft.provider];
  applyFilter(handle);
  setText(handle.hint, 'Couldn’t fetch live model list — showing defaults.');
}

/** Drop the reference to this screen's model field (called on view leave). */
export function clearModelField(): void {
  activeModelField = null;
}
