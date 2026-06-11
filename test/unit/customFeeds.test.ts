import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { installChromeMock } from '../helpers/chromeMock';
import type { CustomFeed } from '../../src/shared/contracts';

beforeEach(() => {
  vi.resetModules();
  installChromeMock();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function load() {
  return import('../../src/background/storage/customFeeds');
}

const feed = (n: number): CustomFeed => ({
  id: `cf_${n}`,
  name: `Feed ${n}`,
  url: `https://example${n}.com/rss.xml`,
});

describe('custom feeds storage', () => {
  it('should return an empty list when nothing is stored', async () => {
    const { listCustomFeeds } = await load();
    expect(await listCustomFeeds()).toEqual([]);
  });

  it('should round-trip feeds through save then list', async () => {
    const { listCustomFeeds, saveCustomFeeds } = await load();
    await saveCustomFeeds([feed(1), feed(2)]);
    expect(await listCustomFeeds()).toEqual([feed(1), feed(2)]);
  });

  it('should cap the stored list at MAX_CUSTOM_FEEDS', async () => {
    const { listCustomFeeds, saveCustomFeeds, MAX_CUSTOM_FEEDS } = await load();
    const many = Array.from({ length: MAX_CUSTOM_FEEDS + 5 }, (_, i) => feed(i));
    await saveCustomFeeds(many);
    expect((await listCustomFeeds()).length).toBe(MAX_CUSTOM_FEEDS);
  });

  it('should read corrupt stored data as an empty list', async () => {
    const fake = installChromeMock();
    vi.resetModules();
    vi.stubGlobal('chrome', fake);
    fake.storage.local.store.set('__signalx_customfeeds_v1', { not: 'an array' });
    const { listCustomFeeds } = await load();
    expect(await listCustomFeeds()).toEqual([]);
  });
});
