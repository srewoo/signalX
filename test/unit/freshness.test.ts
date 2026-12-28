import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installChromeMock } from '../helpers/chromeMock';

const rss = (...items: readonly [string, number][]): string =>
  `<rss><channel>${items.map(([title, daysAgo], i) =>
    `<item><title>${title} - Outlet ${i}</title><link>https://x.com/${i}</link><source url="https://o${i}.com">Outlet ${i}</source><pubDate>${new Date(Date.now() - daysAgo * 86_400_000).toUTCString()}</pubDate></item>`).join('')}</channel></rss>`;

beforeEach(() => { vi.resetModules(); installChromeMock(); });
afterEach(() => vi.unstubAllGlobals());

const load = () => import('../../src/background/feeds/index');

describe('search', () => {
  it('should only return the past 7 days, whatever the feed sends', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(rss(['Rates rise today', 1], ['Rates in autumn', 60]))));
    const res = await (await load()).search('rates', 'GB');
    expect(res.ok && res.value.clusters.flatMap((c) => c.articles.map((a) => a.title)).join()).toContain('Rates rise today');
    expect(res.ok && JSON.stringify(res.value.clusters)).not.toContain('Rates in autumn');
  });
});

describe('opening the feed', () => {
  it('should fetch each source once although the feed and trending both need it', async () => {
    const fetchMock = vi.fn(async (_url: string | URL | Request) => new Response(rss(['Big story', 0.1])));
    vi.stubGlobal('fetch', fetchMock);
    const { getFeed, getTrending } = await load();
    await Promise.all([getFeed('GB', 'top'), getTrending('GB')]);
    const urls = fetchMock.mock.calls.map(([u]) => (u instanceof Request ? u.url : u.toString()));
    expect(urls.length).toBeGreaterThan(3);
    expect(new Set(urls).size).toBe(urls.length);
  });
});
