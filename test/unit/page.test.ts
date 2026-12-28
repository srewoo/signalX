import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { storePageText } = vi.hoisted(() => ({ storePageText: vi.fn() }));
vi.mock('../../src/background/extract/index', () => ({ storePageText }));

const executeScript = vi.fn();
const page = { url: 'https://site.com/story?utm_source=x', title: ' A story ', site: 'Site', published: '', html: '<p>text</p>' };

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('chrome', { tabs: { query: async () => [{ id: 7 }] }, scripting: { executeScript } });
});
afterEach(() => vi.unstubAllGlobals());

const read = async () => (await import('../../src/background/page')).readPage();

describe('readPage', () => {
  it('should turn the open page into a one-article story and keep its text', async () => {
    executeScript.mockResolvedValue([{ result: page }]);
    storePageText.mockResolvedValue('word '.repeat(100));
    const res = await read();
    if (!res.ok) throw new Error(res.error.message);
    expect(res.value.headline).toBe('A story');
    expect(res.value.articles).toHaveLength(1);
    expect(storePageText).toHaveBeenCalledWith(res.value.articles[0]?.id, page.html);
  });

  it('should explain how to give access when Chrome refuses', async () => {
    executeScript.mockRejectedValue(new Error('Cannot access contents of the page'));
    const res = await read();
    expect(!res.ok && res.error.message).toMatch(/Click the SignalX icon/);
  });

  it('should refuse a page without article text, and one that reports a bad address', async () => {
    executeScript.mockResolvedValue([{ result: page }]);
    storePageText.mockResolvedValue('Too short');
    const short = await read();
    expect(!short.ok && short.error.message).toMatch(/No article text/);
    executeScript.mockResolvedValue([{ result: { ...page, url: 'javascript:alert(1)' } }]);
    expect((await read()).ok).toBe(false);
  });
});
