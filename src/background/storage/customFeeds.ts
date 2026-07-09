import { z } from 'zod';
import type { CustomFeed } from '../../shared/contracts';
import { local, readRaw, withSerializedWrite, writeRaw } from './area';
import { customFeedSchema } from './schemas';

/** Persistence for user-added RSS feeds. Validation/orchestration: feeds/custom.ts. */

const KEY = '__signalx_customfeeds_v1';
export const MAX_CUSTOM_FEEDS = 20;
/** Prefix stamped onto every custom-feed id (and thus each article's sourceId). */
export const CUSTOM_FEED_ID_PREFIX = 'cf_';

const listSchema = z.array(customFeedSchema);

export async function listCustomFeeds(): Promise<readonly CustomFeed[]> {
  const raw = await readRaw(local(), KEY);
  const parsed = listSchema.safeParse(raw);
  return parsed.success ? parsed.data.slice(0, MAX_CUSTOM_FEEDS) : [];
}

export async function saveCustomFeeds(feeds: readonly CustomFeed[]): Promise<void> {
  await withSerializedWrite(KEY, async () => {
    await writeRaw(local(), KEY, feeds.slice(0, MAX_CUSTOM_FEEDS));
  });
}
