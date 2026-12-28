import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installChromeMock } from '../helpers/chromeMock';
import type { SavedItem } from '../../src/shared/contracts';

beforeEach(() => { vi.resetModules(); installChromeMock(); });
afterEach(() => vi.unstubAllGlobals());

const load = async () => ({
  ...(await import('../../src/background/storage/library')),
  ...(await import('../../src/background/storage/bookmarks')),
});
const item = (id: string, folderId: string, url = 'https://a.com'): SavedItem => ({
  kind: 'article', id, folderId, savedAt: '2026-12-28T10:00:00.000Z',
  article: { id, title: id, url, sourceId: 's', sourceName: 'S', publishedAt: '2026-12-28T10:00:00.000Z' },
});

describe('export then import', () => {
  it('should restore folders and items on another device', async () => {
    const here = await load();
    const folder = await here.createFolder('Work');
    await here.saveItem(item('1', folder.id));
    const file = await here.exportLibrary();

    vi.resetModules();
    installChromeMock();
    const there = await load();
    expect(await there.importLibrary(file)).toEqual({ added: 1, skipped: 0 });
    const [restored] = await there.listFolders();
    expect(restored?.name).toBe('Work');
    expect((await there.listItems())[0]?.folderId).toBe(restored?.id);
  });

  it('should skip what is already saved and links that are not web pages', async () => {
    const lib = await load();
    const folder = await lib.createFolder('Work');
    await lib.saveItem(item('1', folder.id));
    const file = await lib.exportLibrary();
    const items = [...file.items, item('2', folder.id, 'javascript:alert(1)')];
    expect(await lib.importLibrary({ ...file, items })).toEqual({ added: 0, skipped: 2 });
  });

  it('should keep items whose folder is missing from the file reachable', async () => {
    const lib = await load();
    await lib.importLibrary({ app: 'signalx', version: 1, exportedAt: '', folders: [], items: [item('1', 'gone')] });
    const [folder] = await lib.listFolders();
    expect((await lib.listItems())[0]?.folderId).toBe(folder?.id);
  });
});
