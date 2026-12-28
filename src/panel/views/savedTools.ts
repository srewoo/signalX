/** Saved view toolbar: search, export to a file, import from one. */

import { el, setText } from '../lib/dom';
import { icon } from '../lib/icons';
import { send } from '../lib/messaging';
import { stripCitations } from '../../shared/citations';
import type { SavedItem, SavedLibrary } from '../../shared/contracts';

const MAX_IMPORT_BYTES = 20_000_000;

function searchText(item: SavedItem): string {
  if (item.kind === 'article') return `${item.article.title} ${item.article.sourceName} ${item.article.snippet ?? ''}`;
  const s = item.summary.sections;
  return stripCitations([
    item.headline, s.whatHappened, ...s.keyEvents, ...s.importantQuotes, s.whatHappensNext, ...(s.keyFacts ?? []),
    ...(item.summary.sources ?? []).map((x) => x.sourceName),
  ].join(' '));
}

/** Items containing every word of the query, in any order. */
export function searchSaved(items: readonly SavedItem[], query: string): readonly SavedItem[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return items.filter((item) => {
    const text = searchText(item).toLowerCase();
    return words.every((w) => text.includes(w));
  });
}

export function savedSearch(onQuery: (query: string) => void): HTMLElement {
  const input = el('input', {
    type: 'search', placeholder: 'Search saved items', 'aria-label': 'Search saved items',
    onInput: () => onQuery(input.value.trim()),
  });
  return el('div', { class: 'search-input' }, [icon('search', 16), input]);
}

function download(library: SavedLibrary): void {
  const url = URL.createObjectURL(new Blob([JSON.stringify(library, null, 2)], { type: 'application/json' }));
  const link = el('a', { href: url });
  link.download = `signalx-saved-${library.exportedAt.slice(0, 10)}.json`;
  link.click();
  // Give the download time to start reading the blob.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

async function importFile(file: File): Promise<{ readonly message: string; readonly added: number }> {
  if (file.size > MAX_IMPORT_BYTES) return { message: 'That file is too large to be a SignalX backup.', added: 0 };
  let library: SavedLibrary;
  try {
    // Checked in full by the background before anything is stored.
    library = JSON.parse(await file.text()) as SavedLibrary;
  } catch {
    return { message: 'That file is not a SignalX backup. Choose a file made with Export.', added: 0 };
  }
  const res = await send({ type: 'bookmarks/import', library });
  if (!res.ok) return { message: 'That file is not a SignalX backup, or part of it is damaged. Nothing was added.', added: 0 };
  const { added, skipped } = res.value;
  return { message: `Added ${added}. ${skipped > 0 ? `Skipped ${skipped} you already had or that could not be used.` : ''}`.trim(), added };
}

/** `onImported` runs after items were added, with the message to show. */
export function backupSection(hasItems: boolean, onImported: (message: string) => void, initial = ''): HTMLElement {
  const status = el('div', { class: 'hint', 'aria-live': 'polite' }, [initial]);
  const picker = el('input', { type: 'file', 'aria-label': 'SignalX backup file' });
  picker.accept = 'application/json,.json';
  picker.hidden = true;
  picker.addEventListener('change', () => {
    const file = picker.files?.[0];
    if (!file) return;
    setText(status, 'Importing…');
    void importFile(file).then(({ message, added }) => {
      picker.value = '';
      if (added > 0) onImported(message);
      else setText(status, message);
    });
  });
  const onExport = async (): Promise<void> => {
    const res = await send({ type: 'bookmarks/export' });
    if (!res.ok) {
      setText(status, res.error.message);
      return;
    }
    download(res.value);
    setText(status, `Exported ${res.value.items.length} saved items.`);
  };
  return el('div', {}, [
    el('h2', { class: 'section-h' }, ['Backup']),
    el('p', { class: 'hint' }, ['Saved items live only in this browser. Export them to a file to keep a copy or move them to another computer.']),
    el('div', { class: 'actions-row', style: 'margin:8px 0;' }, [
      el('button', { class: 'act-btn', disabled: !hasItems, onClick: () => void onExport() }, ['Export']),
      el('button', { class: 'act-btn', onClick: () => picker.click() }, ['Import']),
    ]),
    picker,
    status,
  ]);
}
