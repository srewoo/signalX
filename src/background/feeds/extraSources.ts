import type { FeedSource } from './sources';
import { googleNews } from './googleNews';
import {
  AGENCIABRASIL_CATEGORY,
  ARABIAN_BUSINESS_CATEGORY,
  ARSTECHNICA_CATEGORY,
  CBC_CATEGORY,
  CNBC_CATEGORY,
  ESPN_CATEGORY,
  FOLHA_CATEGORY,
  FRANCE24_CATEGORY,
  GLOBALNEWS_CATEGORY,
  HACKERNEWS_CATEGORY,
  IRISHTIMES_CATEGORY,
  JAPANTIMES_CATEGORY,
  JAPANTODAY_CATEGORY,
  LEMONDE_CATEGORY,
  LIBERATION_CATEGORY,
  LIVEMINT_CATEGORY,
  NATIONAL_AE_CATEGORY,
  NEWS24_CATEGORY,
  NIKKEI_CATEGORY,
  NPR_CATEGORY,
  POLITICO_CATEGORY,
  RTE_CATEGORY,
  SCROLL_CATEGORY,
  SPIEGEL_CATEGORY,
  TAGESSCHAU_CATEGORY,
  TECHCRUNCH_CATEGORY,
  THEJOURNAL_CATEGORY,
  VERGE_CATEGORY,
  ZEIT_CATEGORY,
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
  // ── Canada ──
  {
    sourceId: 'cbc',
    sourceName: 'CBC',
    countries: ['CA'],
    url: (_country, category) => CBC_CATEGORY[category] ?? null,
  },
  {
    sourceId: 'globalnews',
    sourceName: 'Global News',
    countries: ['CA'],
    url: (_country, category) => GLOBALNEWS_CATEGORY[category] ?? null,
  },
  // ── Ireland ──
  {
    sourceId: 'rte',
    sourceName: 'RTÉ',
    countries: ['IE'],
    url: (_country, category) => RTE_CATEGORY[category] ?? null,
  },
  {
    sourceId: 'irishtimes',
    sourceName: 'The Irish Times',
    countries: ['IE'],
    url: (_country, category) => IRISHTIMES_CATEGORY[category] ?? null,
  },
  {
    sourceId: 'thejournal',
    sourceName: 'TheJournal.ie',
    countries: ['IE'],
    url: (_country, category) => THEJOURNAL_CATEGORY[category] ?? null,
  },
  // ── Germany ──
  {
    sourceId: 'spiegel',
    sourceName: 'Der Spiegel',
    countries: ['DE'],
    url: (_country, category) => SPIEGEL_CATEGORY[category] ?? null,
  },
  {
    sourceId: 'tagesschau',
    sourceName: 'Tagesschau',
    countries: ['DE'],
    url: (_country, category) => TAGESSCHAU_CATEGORY[category] ?? null,
  },
  {
    sourceId: 'zeit',
    sourceName: 'Die Zeit',
    countries: ['DE'],
    url: (_country, category) => ZEIT_CATEGORY[category] ?? null,
  },
  // ── France ──
  {
    sourceId: 'france24',
    sourceName: 'France 24',
    countries: ['FR'],
    url: (_country, category) => FRANCE24_CATEGORY[category] ?? null,
  },
  {
    sourceId: 'lemonde',
    sourceName: 'Le Monde',
    countries: ['FR'],
    url: (_country, category) => LEMONDE_CATEGORY[category] ?? null,
  },
  {
    sourceId: 'liberation',
    sourceName: 'Libération',
    countries: ['FR'],
    url: (_country, category) => LIBERATION_CATEGORY[category] ?? null,
  },
  // ── Japan (English-language sources) ──
  {
    sourceId: 'japantimes',
    sourceName: 'The Japan Times',
    countries: ['JP'],
    url: (_country, category) => JAPANTIMES_CATEGORY[category] ?? null,
  },
  {
    sourceId: 'nikkei',
    sourceName: 'Nikkei Asia',
    countries: ['JP'],
    url: (_country, category) => NIKKEI_CATEGORY[category] ?? null,
  },
  {
    sourceId: 'japantoday',
    sourceName: 'Japan Today',
    countries: ['JP'],
    url: (_country, category) => JAPANTODAY_CATEGORY[category] ?? null,
  },
  // ── Brazil ──
  {
    sourceId: 'folha',
    sourceName: 'Folha de S.Paulo',
    countries: ['BR'],
    url: (_country, category) => FOLHA_CATEGORY[category] ?? null,
  },
  {
    sourceId: 'agenciabrasil',
    sourceName: 'Agência Brasil',
    countries: ['BR'],
    url: (_country, category) => AGENCIABRASIL_CATEGORY[category] ?? null,
  },
  // ── South Africa ──
  {
    sourceId: 'news24',
    sourceName: 'News24',
    countries: ['ZA'],
    url: (_country, category) => NEWS24_CATEGORY[category] ?? null,
  },
];
