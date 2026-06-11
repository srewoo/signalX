import type { FeedSource } from './sources';
import { googleNews } from './googleNews';
import {
  ARABIAN_BUSINESS_CATEGORY,
  ARSTECHNICA_CATEGORY,
  CNBC_CATEGORY,
  ESPN_CATEGORY,
  HACKERNEWS_CATEGORY,
  LIVEMINT_CATEGORY,
  NATIONAL_AE_CATEGORY,
  NPR_CATEGORY,
  POLITICO_CATEGORY,
  SCROLL_CATEGORY,
  TECHCRUNCH_CATEGORY,
  VERGE_CATEGORY,
} from './nativeFeeds';

/**
 * Registry extension (2026-06 source expansion). Same rules as sources.ts:
 * native feed wherever one verifies live; Google News site: proxy only where
 * no native feed exists (Khaleej Times, Gulf News); a missing category returns
 * null — never a silent fallback to a home feed.
 *
 * Verified-dead candidates deliberately omitted: AP (no public RSS),
 * ThePrint/The Wire (bot-blocked, 200 with zero items).
 */
export const EXTRA_SOURCES: readonly FeedSource[] = [
  // ── US ──
  {
    sourceId: 'npr',
    sourceName: 'NPR',
    countries: ['US', 'GLOBAL'],
    url: (_country, category) => NPR_CATEGORY[category] ?? null,
  },
  {
    sourceId: 'politico',
    sourceName: 'Politico',
    countries: ['US', 'GLOBAL'],
    url: (_country, category) => POLITICO_CATEGORY[category] ?? null,
  },
  {
    sourceId: 'cnbc',
    sourceName: 'CNBC',
    countries: ['US', 'GLOBAL'],
    url: (_country, category) => CNBC_CATEGORY[category] ?? null,
  },
  {
    sourceId: 'espn',
    sourceName: 'ESPN',
    countries: ['US', 'GLOBAL'],
    url: (_country, category) => ESPN_CATEGORY[category] ?? null,
  },
  // ── UAE (previously zero local sources) ──
  {
    sourceId: 'thenational',
    sourceName: 'The National',
    countries: ['AE'],
    url: (_country, category) => NATIONAL_AE_CATEGORY[category] ?? null,
  },
  {
    sourceId: 'khaleejtimes',
    sourceName: 'Khaleej Times',
    countries: ['AE'],
    // No native RSS (all paths 404, verified 2026-06) — Google News proxy.
    url: (country, category) => googleNews(country, category, 'khaleejtimes.com'),
  },
  {
    sourceId: 'gulfnews',
    sourceName: 'Gulf News',
    countries: ['AE'],
    // No native RSS (all paths 404, verified 2026-06) — Google News proxy.
    url: (country, category) => googleNews(country, category, 'gulfnews.com'),
  },
  {
    sourceId: 'arabianbusiness',
    sourceName: 'Arabian Business',
    countries: ['AE'],
    url: (_country, category) => ARABIAN_BUSINESS_CATEGORY[category] ?? null,
  },
  // ── India ──
  {
    sourceId: 'livemint',
    sourceName: 'Mint',
    countries: ['IN'],
    url: (_country, category) => LIVEMINT_CATEGORY[category] ?? null,
  },
  {
    sourceId: 'scroll',
    sourceName: 'Scroll.in',
    countries: ['IN'],
    url: (_country, category) => SCROLL_CATEGORY[category] ?? null,
  },
  // ── Tech verticals (every country, tech category only) ──
  {
    sourceId: 'techcrunch',
    sourceName: 'TechCrunch',
    countries: 'all',
    url: (_country, category) => TECHCRUNCH_CATEGORY[category] ?? null,
  },
  {
    sourceId: 'theverge',
    sourceName: 'The Verge',
    countries: 'all',
    url: (_country, category) => VERGE_CATEGORY[category] ?? null,
  },
  {
    sourceId: 'arstechnica',
    sourceName: 'Ars Technica',
    countries: 'all',
    url: (_country, category) => ARSTECHNICA_CATEGORY[category] ?? null,
  },
  {
    sourceId: 'hackernews',
    sourceName: 'Hacker News',
    countries: 'all',
    url: (_country, category) => HACKERNEWS_CATEGORY[category] ?? null,
  },
];
