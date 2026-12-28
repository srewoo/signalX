import type { Folder, SavedItem, SavedLibrary } from '../../shared/contracts';
import { createFolder, listFolders, listItems, saveItem } from './bookmarks';

/** Backup and restore for saved items. */

const ORPHAN_FOLDER = 'Imported';

export async function exportLibrary(): Promise<SavedLibrary> {
  const [folders, items] = await Promise.all([listFolders(), listItems()]);
  return { app: 'signalx', version: 1, exportedAt: new Date().toISOString(), folders, items };
}

function isSafe(item: SavedItem): boolean {
  return item.kind === 'summary' || /^https?:\/\//i.test(item.article.url);
}

/**
 * Merge a backup into what is saved. Existing items win, folders with the same
 * name are reused, and items whose folder is missing from the file are kept in
 * their own folder instead of becoming unreachable.
 */
export async function importLibrary(library: SavedLibrary): Promise<{ added: number; skipped: number }> {
  const existing = new Set((await listItems()).map((i) => i.id));
  const wanted = library.items.filter((i) => !existing.has(i.id) && isSafe(i));
  const target = new Map<string, Folder>();
  for (const item of wanted) {
    if (!target.has(item.folderId)) {
      const name = library.folders.find((f) => f.id === item.folderId)?.name ?? ORPHAN_FOLDER;
      target.set(item.folderId, await createFolder(name));
    }
    const folder = target.get(item.folderId);
    if (folder) await saveItem({ ...item, folderId: folder.id });
  }
  return { added: wanted.length, skipped: library.items.length - wanted.length };
}
