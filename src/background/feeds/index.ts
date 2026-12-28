import type {
  Article,
  Category,
  CountryCode,
  Result,
  StoryCluster,
} from '../../shared/contracts';
import { appError, err, ok } from '../result';
import { log } from '../logger';
import { getPrefs, getProvider } from '../storage/settings';
import { CUSTOM_FEED_ID_PREFIX } from '../storage/customFeeds';
import { listCustomFeeds } from './custom';
import { pinClusters, rankClusters } from './cluster';
import { clusterSmart } from './embedCache';
import { recordFetchOutcomes } from './health';
import { applyMutes } from './mute';
import { fetchFeed } from './rss';
import { googleNewsSearch, sourcesFor } from './sources';
import { trendingTopics } from './trending';
import {
  getClusterById,
  indexClusters,
  readFeedCache,
  writeFeedCache,
} from './cache';

export { getClusterById };

interface AggregateResult {
  readonly articles: readonly Article[];
  readonly anyOk: boolean;
}

/** A cluster is "custom" if any of its articles came from a user-added feed. */
function hasCustomArticle(cluster: StoryCluster): boolean {
  return cluster.articles.some((a) => a.sourceId.startsWith(CUSTOM_FEED_ID_PREFIX));
}

const DAY_MS = 24 * 60 * 60 * 1000;
/** Some feeds never drop old items, and undated relevance results can be years old. */
const MAX_AGE_MS = 7 * DAY_MS;
/** Blogs people add themselves often post less than weekly. */
const MAX_CUSTOM_AGE_MS = 30 * DAY_MS;

export function isCurrent(article: Article, now = Date.now()): boolean {
  const limit = article.sourceId.startsWith(CUSTOM_FEED_ID_PREFIX) ? MAX_CUSTOM_AGE_MS : MAX_AGE_MS;
  return now - Date.parse(article.publishedAt) <= limit;
}

/** Fetch every source for a country/category in parallel; tolerate partial failure. */
async function aggregate(country: CountryCode, category: Category): Promise<AggregateResult> {
  const sources = sourcesFor(country);
  // User-added feeds participate in `top` for every country. They lead the job
  // list so that when the same story arrives from both a native source and a
  // custom feed, the custom copy wins the canonical-url dedup below.
  const custom = category === 'top' ? await listCustomFeeds() : [];
  const jobs = [
    ...custom.map((f) => ({ id: f.id, name: f.name, url: f.url })),
    ...sources
      .map((s) => ({ id: s.sourceId, name: s.sourceName, url: s.url(country, category) }))
      .filter((s): s is { id: string; name: string; url: string } => s.url !== null),
  ];
  const results = await Promise.all(jobs.map((j) => fetchFeed(j.url, j.id, j.name)));
  const articles: Article[] = [];
  const outcomes = new Map<string, boolean>();
  // The same story often appears in several feeds (e.g. a native feed and a
  // Google-News-proxied source). Their canonical URLs hash to one id — dedup on
  // it here so a cluster can't hold the same article twice.
  const seen = new Set<string>();
  let anyOk = false;
  results.forEach((r, i) => {
    const job = jobs[i];
    if (job) outcomes.set(job.id, !r.failed);
    if (!r.failed) anyOk = true;
    for (const a of r.articles) {
      if (seen.has(a.id) || !isCurrent(a)) continue;
      seen.add(a.id);
      articles.push(a);
    }
  });
  // Health ledger is advisory — fire and forget.
  void recordFetchOutcomes(outcomes);
  return { articles, anyOk };
}

export interface FeedResponse {
  readonly clusters: readonly StoryCluster[];
  readonly fetchedAt: string;
  readonly fromCache: boolean;
}

/**
 * Get a country/category feed with stale-while-revalidate. Fresh cache is
 * served immediately; stale or missing cache triggers a network fetch, falling
 * back to stale data (fromCache:true) when the network fails.
 */
export async function getFeed(
  country: CountryCode,
  category: Category,
): Promise<Result<FeedResponse>> {
  const res = await loadShared(country, category);
  if (!res.ok) return res;
  return ok({ ...res.value, clusters: await withoutMuted(res.value.clusters) });
}

/** Apply the reader's mutes, indexing any story whose id changed as a result. */
async function withoutMuted(clusters: readonly StoryCluster[]): Promise<readonly StoryCluster[]> {
  const shown = applyMutes(clusters, await getPrefs());
  const known = new Set(clusters);
  const changed = shown.filter((c) => !known.has(c));
  if (changed.length > 0) await indexClusters(changed);
  return shown;
}

const inFlight = new Map<string, Promise<Result<FeedResponse>>>();

/**
 * The panel asks for the feed and its trending topics together, and both need
 * the same articles. Sharing the load keeps that to one fetch per source.
 */
function loadShared(country: CountryCode, category: Category): Promise<Result<FeedResponse>> {
  const scope = `${country}:${category}`;
  const running = inFlight.get(scope);
  if (running) return running;
  const load = loadFeed(country, category, scope).finally(() => inFlight.delete(scope));
  inFlight.set(scope, load);
  return load;
}

async function loadFeed(
  country: CountryCode,
  category: Category,
  scope: string,
): Promise<Result<FeedResponse>> {
  const cached = await readFeedCache(scope);
  if (cached && cached.fresh) {
    await indexClusters(cached.clusters);
    // A fresh cache hit is normal operation, not a degraded/offline state.
    // fromCache:true is reserved for the stale-fallback-on-network-failure path
    // below, which is what drives the panel's "offline" banner.
    return ok({ clusters: cached.clusters, fetchedAt: cached.fetchedAt, fromCache: false });
  }

  const { articles, anyOk } = await aggregate(country, category);
  if (anyOk && articles.length === 0) {
    // Sources responded (HTTP 200) but parsing yielded nothing — a likely
    // parser/format regression, NOT an outage. Log distinctly so it doesn't
    // hide behind the offline fallback below.
    log.warn('feed sources responded but parsed zero items', { scope });
  }
  if (!anyOk || articles.length === 0) {
    if (cached) {
      log.warn('feed network failed; serving stale', { scope });
      await indexClusters(cached.clusters);
      return ok({ clusters: cached.clusters, fetchedAt: cached.fetchedAt, fromCache: true });
    }
    return err(
      appError('FEED_UNAVAILABLE', 'Could not load news right now. Check your connection.'),
    );
  }

  const provider = await getProvider();
  const { clusters, mode } = await clusterSmart(articles, provider);
  if (mode === 'lexical' && provider) {
    log.warn('clustering mode', { scope, mode });
  }
  // In `top`, pin clusters that include a user-added feed's article to the head
  // of the list so custom sources surface first (still newest-first among
  // themselves). Other categories carry no custom articles, so this is a no-op.
  // Rank by importance (outlet coverage × recency) before pinning, so pinned
  // custom-feed clusters and the rest are each importance-ordered.
  const ranked = rankClusters(clusters);
  const ordered =
    category === 'top' ? pinClusters(ranked, hasCustomArticle) : ranked;
  const fetchedAt = new Date().toISOString();
  await writeFeedCache(scope, ordered, fetchedAt);
  return ok({ clusters: ordered, fetchedAt, fromCache: false });
}

/** Trending topics for a country, derived from the cached/fresh top feed. */
export async function getTrending(country: CountryCode): Promise<Result<{ topics: readonly string[] }>> {
  const feed = await getFeed(country, 'top');
  if (!feed.ok) return err(feed.error);
  const articles = feed.value.clusters.flatMap((c) => c.articles);
  return ok({ topics: trendingTopics(articles) });
}

export interface SearchResponse {
  readonly clusters: readonly StoryCluster[];
  readonly totalArticles: number;
}

/** Keyword search via Google News RSS. Always indexes resulting clusters. */
export async function search(query: string, country: CountryCode): Promise<Result<SearchResponse>> {
  const trimmed = query.trim();
  if (!trimmed) return ok({ clusters: [], totalArticles: 0 });
  const url = googleNewsSearch(trimmed, country);
  const res = await fetchFeed(url, 'gnews', 'Google News');
  void recordFetchOutcomes(new Map([['gnews', !res.failed]]));
  if (res.failed) {
    return err(appError('FEED_UNAVAILABLE', 'Search is unavailable right now. Try again shortly.'));
  }
  const provider = await getProvider();
  const { clusters } = await clusterSmart(res.articles.filter((a) => isCurrent(a)), provider);
  await indexClusters(clusters);
  const shown = await withoutMuted(clusters);
  return ok({ clusters: shown, totalArticles: shown.reduce((n, c) => n + c.articles.length, 0) });
}
