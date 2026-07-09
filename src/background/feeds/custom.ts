import type { CustomFeed, Result } from '../../shared/contracts';
import { stableHash } from '../hash';
import { appError, err, ok } from '../result';
import {
  CUSTOM_FEED_ID_PREFIX,
  MAX_CUSTOM_FEEDS,
  listCustomFeeds,
  saveCustomFeeds,
} from '../storage/customFeeds';
import { fetchFeed } from './rss';

export { listCustomFeeds };

/**
 * Add a user feed. The URL is validated by actually fetching and parsing it
 * once — a URL that doesn't yield at least one article is rejected, so broken
 * links can't silently pollute the registry. (Host access for non-bundled
 * origins is requested by the panel via chrome.permissions before this call.)
 */
export async function addCustomFeed(url: string, name: string): Promise<Result<CustomFeed>> {
  const feeds = await listCustomFeeds();
  if (feeds.length >= MAX_CUSTOM_FEEDS) {
    return err(appError('INTERNAL', `Limit of ${MAX_CUSTOM_FEEDS} custom feeds reached.`));
  }
  if (feeds.some((f) => f.url === url)) {
    return err(appError('INTERNAL', 'That feed is already added.'));
  }
  const id = `${CUSTOM_FEED_ID_PREFIX}${stableHash(url)}`;
  const probe = await fetchFeed(url, id, name);
  if (probe.failed || probe.articles.length === 0) {
    return err(
      appError(
        'FEED_UNAVAILABLE',
        'Could not read an RSS/Atom feed at that URL. Check the address and site permission.',
      ),
    );
  }
  const feed: CustomFeed = { id, name, url };
  await saveCustomFeeds([...feeds, feed]);
  return ok(feed);
}

export async function removeCustomFeed(id: string): Promise<void> {
  const feeds = await listCustomFeeds();
  await saveCustomFeeds(feeds.filter((f) => f.id !== id));
}
