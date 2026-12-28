/**
 * Saved / Bookmarks.
 *
 * Root view: folders list + recently saved. Tapping a folder drills into its
 * items. A saved summary expands in place; a saved article opens in a background
 * tab. Each row has a remove button that drops the row from the DOM on success,
 * with an inline error on failure.
 */

import { el, render, setText } from '../lib/dom';
import { icon } from '../lib/icons';
import { topbar, backbar } from '../components/chrome';
import { skelRows } from '../components/skeletons';
import { errorCard } from '../components/errorCard';
import { relativeTime } from '../lib/time';
import { send } from '../lib/messaging';
import { backupSection, savedSearch, searchSaved } from './savedTools';
import { navEpoch } from '../router';
import { renderSummarySections } from './summarySections';
import type { Folder, SavedItem } from '../../shared/contracts';

const RECENT_LIMIT = 10;

// Bumped on each root/folder load so an in-flight fetch from a superseded view
// (e.g. drilling into a folder, then going back) can't render stale results.
let savedSeq = 0;

const itemCountLabel = (n: number): string => `${n} item${n === 1 ? '' : 's'}`;
const newestFirst = (items: readonly SavedItem[]): SavedItem[] =>
  [...items].sort((a, b) => b.savedAt.localeCompare(a.savedAt));

export function renderSaved(root: HTMLElement): void {
  void loadRoot(root, el('div', { class: 'content' }));
}

// ───────────────────────── Root (folders + recent) ─────────────────────────

async function loadRoot(root: HTMLElement, content: HTMLElement, notice = ''): Promise<void> {
  const token = ++savedSeq;
  const e = navEpoch();
  render(root, topbar('Saved', 'saved'), content);
  render(content, skelRows(3));

  const [foldersRes, itemsRes] = await Promise.all([
    send({ type: 'bookmarks/listFolders' }),
    send({ type: 'bookmarks/list' }),
  ]);

  if (token !== savedSeq || navEpoch() !== e) return;

  const failed = !foldersRes.ok ? foldersRes : !itemsRes.ok ? itemsRes : null;
  if (failed && !failed.ok) {
    render(content, errorCard(failed.error, { onRetry: () => void loadRoot(root, content) }));
    return;
  }
  if (!foldersRes.ok || !itemsRes.ok) return;

  const folders = foldersRes.value;
  const items = itemsRes.value;
  const backup = backupSection(items.length > 0, (message) => void loadRoot(root, content, message), notice);

  if (folders.length === 0 && items.length === 0) {
    render(content, el('div', { class: 'empty-state' }, ['Nothing saved yet. Open a story, create a summary, then press Save to keep it here.']), backup);
    return;
  }

  const list = el('div', {});
  const show = (query: string): void => {
    if (query) render(list, ...searchResults(items, query));
    else render(list, foldersSection(root, content, folders, items), recentSection(items), backup);
  };
  render(content, savedSearch(show), el('div', { style: 'height:16px;' }), list);
  show('');
}

function searchResults(items: readonly SavedItem[], query: string): readonly HTMLElement[] {
  const found = newestFirst(searchSaved(items, query));
  return found.length > 0
    ? [el('p', { class: 'hint', role: 'status' }, [itemCountLabel(found.length)]), ...found.map((item) => savedRow(item))]
    : [el('div', { class: 'empty-state', role: 'status' }, [`Nothing saved matches "${query}". Try fewer words.`])];
}

function foldersSection(root: HTMLElement, content: HTMLElement, folders: readonly Folder[], items: readonly SavedItem[]): HTMLElement | null {
  if (folders.length === 0) return null;
  const count = (id: string): number => items.filter((i) => i.folderId === id).length;
  return el('div', {}, [
    el('h2', { class: 'section-h' }, ['Folders']),
    ...folders.map((f) => folderRow(root, content, f, count(f.id))),
  ]);
}

/**
 * Folder row: open button + delete. Delete swaps the row into an inline confirm
 * (item count spelled out): destructive actions never fire on a single click.
 */
function folderRow(root: HTMLElement, content: HTMLElement, f: Folder, itemCount: number): HTMLElement {
  const open = el('button', {
    class: 'folder-open',
    'aria-label': `Open folder ${f.name}, ${itemCountLabel(itemCount)}`,
    onClick: () => void loadFolder(root, content, f),
  }, [
    icon('folder', 16),
    el('span', { class: 'f-name' }, [f.name]),
    el('span', { class: 'f-count' }, [itemCountLabel(itemCount)]),
  ]);

  const del = el('button', {
    class: 'row-remove folder-del',
    'aria-label': `Delete folder ${f.name}`,
    title: 'Delete folder',
    onClick: () => confirmState(),
  }, [icon('trash', 16)]);

  const row = el('div', { class: 'folder-row' }, [open, del]);

  function confirmState(): void {
    const msg = itemCount > 0
      ? `Delete "${f.name}" and its ${itemCountLabel(itemCount)}?`
      : `Delete "${f.name}"?`;
    const onConfirm = async (): Promise<void> => {
      const res = await send({ type: 'bookmarks/removeFolder', folderId: f.id });
      if (res.ok) {
        void loadRoot(root, content); // refresh counts + recent list
        return;
      }
      setText(warn, res.error.message);
    };
    const confirm = el('button', { class: 'act-btn danger', onClick: () => void onConfirm() }, ['Delete']);
    const cancel = el('button', { class: 'act-btn', onClick: () => {
      row.replaceChildren(open, del);
      del.focus();
    } }, ['Cancel']);
    const warn = el('span', { class: 'f-name', role: 'alert' }, [msg]);
    row.replaceChildren(warn, confirm, cancel);
    cancel.focus();
  }

  return row;
}

function recentSection(items: readonly SavedItem[]): HTMLElement | null {
  if (items.length === 0) return null;
  return el('div', {}, [
    el('h2', { class: 'section-h' }, ['Recently saved']),
    ...newestFirst(items).slice(0, RECENT_LIMIT).map((item) => savedRow(item)),
  ]);
}

// ───────────────────────── Folder drill-down ─────────────────────────

async function loadFolder(root: HTMLElement, content: HTMLElement, folder: Folder): Promise<void> {
  const token = ++savedSeq;
  const e = navEpoch();
  render(root, backbar('Saved', () => void loadRoot(root, content), { title: folder.name }), content);
  render(content, skelRows(3));

  const res = await send({ type: 'bookmarks/list', folderId: folder.id });
  if (token !== savedSeq || navEpoch() !== e) return;
  if (!res.ok) {
    render(content, errorCard(res.error, { onRetry: () => void loadFolder(root, content, folder) }));
    return;
  }

  if (res.value.length === 0) {
    render(content, el('div', { class: 'empty-state' }, ['This folder is empty. Pick it when you save a summary to add something.']));
    return;
  }
  render(content, ...newestFirst(res.value).map((item) => savedRow(item)));
}

// ───────────────────────── Saved row ─────────────────────────

/** Headline control: summaries expand below the row, articles open in a tab. */
function openControl(item: SavedItem, detail: HTMLElement): HTMLButtonElement {
  if (item.kind === 'article') {
    return el('button', { class: 'card-open', title: 'Opens in a background tab', onClick: () => {
      void send({ type: 'tabs/openSources', urls: [item.article.url] });
    } }, [item.article.title]);
  }
  const btn = el('button', { class: 'card-open', onClick: () => {
    const show = detail.hidden;
    if (show && !detail.firstChild) detail.appendChild(renderSummarySections(item.summary));
    detail.hidden = !show;
    btn.setAttribute('aria-expanded', String(show));
  } }, [item.headline]);
  btn.setAttribute('aria-expanded', 'false');
  return btn;
}

function savedRow(item: SavedItem): HTMLElement {
  const headline = item.kind === 'summary' ? item.headline : item.article.title;
  const origin = item.kind === 'summary' ? 'Summary' : item.article.sourceName;

  const detail = el('div', { class: 'saved-detail' });
  detail.hidden = true;
  const error = el('div', { class: 'key-status bad', role: 'alert' });

  const onRemove = async (): Promise<void> => {
    remove.disabled = true;
    setText(error, '');
    const res = await send({ type: 'bookmarks/remove', id: item.id });
    if (res.ok) {
      card.remove();
      return;
    }
    remove.disabled = false;
    setText(error, res.error.message);
  };
  const remove = el('button', {
    class: 'row-remove',
    'aria-label': `Remove "${headline}" from saved`,
    title: 'Remove',
    onClick: () => void onRemove(),
  }, [icon('trash', 16)]);

  const card = el('article', { class: 'card' }, [
    el('div', { class: 'saved-head' }, [
      el('div', { class: 'saved-body' }, [
        el('div', { class: 'meta' }, [el('span', { class: 'src' }, [origin]), `Saved ${relativeTime(item.savedAt)}`]),
        el('h3', {}, [openControl(item, detail)]),
      ]),
      remove,
    ]),
    error,
    detail,
  ]);
  return card;
}
