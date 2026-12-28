import type { Category, CountryCode } from '../../shared/contracts';
import { BALANCE_SOURCES } from './balanceSources';
import { EXTRA_SOURCES } from './extraSources';
import { googleNews, googleNewsSearch } from './googleNews';
import {
  ABC_AU_CATEGORY,
  ALJAZEERA_CATEGORY,
  BBC_CATEGORY,
  CNA_CATEGORY,
  DW_CATEGORY,
  GUARDIAN_CATEGORY,
  HINDU_CATEGORY,
  HT_CATEGORY,
  IE_CATEGORY,
  NDTV_CATEGORY,
  NYT_CATEGORY,
  ST_CATEGORY,
  TOI_FEED_IDS,
  TOI_TOP_URL,
  WSJ_CATEGORY,
} from './nativeFeeds';

/**
 * Feed registry. Native publisher RSS wherever a stable feed exists (see
 * nativeFeeds.ts — all URLs verified live); the Google News site:-scoped query
 * only where no native feed is possible (CNN: rss.cnn.com TLS is broken;
 * Reuters: discontinued public RSS in 2020) or for the odd missing category.
 *
 * HARD RULE: a category feed must NEVER silently fall back to a source's
 * top/home feed. If a source has no category-specific feed for the requested
 * category, its `url()` returns null and the source is simply dropped for that
 * combo. Wrong content is worse than fewer sources.
 */

export interface FeedSource {
  readonly sourceId: string;
  readonly sourceName: string;
  /** Countries this source is offered for; 'all' = every country incl. GLOBAL. */
  readonly countries: 'all' | readonly CountryCode[];
  /** Returns an RSS/Atom URL, or null if this source has no feed for the combo. */
  readonly url: (country: CountryCode, category: Category) => string | null;
}

function toiUrl(category: Category): string | null {
  if (category === 'top') return TOI_TOP_URL;
  const id = TOI_FEED_IDS[category];
  return id ? `https://timesofindia.indiatimes.com/rssfeeds/${id}.cms` : null;
}

/** The Guardian's `top` is edition-specific; category paths are shared. */
const GUARDIAN_TOP: Partial<Record<CountryCode, string>> = {
  GB: 'https://www.theguardian.com/uk/rss',
  AU: 'https://www.theguardian.com/au/rss',
};

function guardianUrl(country: CountryCode, category: Category): string | null {
  if (category === 'top') {
    return GUARDIAN_TOP[country] ?? 'https://www.theguardian.com/world/rss';
  }
  return GUARDIAN_CATEGORY[category] ?? null;
}

export const SOURCES: readonly FeedSource[] = [
  // ── Global wires/broadcasters (every country) ──
  {
    sourceId: 'bbc',
    sourceName: 'BBC',
    countries: 'all',
    url: (_country, category) => BBC_CATEGORY[category] ?? null,
  },
  {
    sourceId: 'cnn',
    sourceName: 'CNN',
    countries: 'all',
    // rss.cnn.com serves only plain http (TLS broken — verified 2026-06), so
    // CNN stays on the Google News proxy until CNN fixes its RSS host.
    url: (country, category) => googleNews(country, category, 'cnn.com'),
  },
  {
    sourceId: 'reuters',
    sourceName: 'Reuters',
    countries: 'all',
    // Reuters discontinued public RSS in 2020 — Google News proxy is the only
    // keyless option.
    url: (country, category) => googleNews(country, category, 'reuters.com'),
  },
  {
    sourceId: 'aljazeera',
    sourceName: 'Al Jazeera',
    countries: 'all',
    url: (_country, category) => ALJAZEERA_CATEGORY[category] ?? null,
  },
  {
    sourceId: 'dw',
    sourceName: 'DW',
    countries: 'all',
    url: (_country, category) => DW_CATEGORY[category] ?? null,
  },
  // ── US ──
  {
    sourceId: 'nyt',
    sourceName: 'The New York Times',
    countries: ['US', 'GLOBAL'],
    url: (_country, category) => NYT_CATEGORY[category] ?? null,
  },
  {
    sourceId: 'wsj',
    sourceName: 'The Wall Street Journal',
    countries: ['US', 'GLOBAL'],
    url: (_country, category) => WSJ_CATEGORY[category] ?? null,
  },
  // ── UK + AU (Guardian runs dedicated editions for both) ──
  {
    sourceId: 'guardian',
    sourceName: 'The Guardian',
    countries: ['GB', 'AU', 'GLOBAL'],
    url: guardianUrl,
  },
  // ── Australia ──
  {
    sourceId: 'abcau',
    sourceName: 'ABC News (AU)',
    countries: ['AU'],
    url: (_country, category) => ABC_AU_CATEGORY[category] ?? null,
  },
  // Sydney Morning Herald dropped 2026-07: every www.smh.com.au/rss/*.xml feed
  // times out / connection-resets from all regions (verified via the feed
  // monitor and curl) — a hard block, not a transient outage. AU still has ABC
  // and The Guardian (AU edition).
  // ── India ──
  {
    sourceId: 'toi',
    sourceName: 'Times of India',
    countries: ['IN'],
    url: (_country, category) => toiUrl(category),
  },
  {
    sourceId: 'ht',
    sourceName: 'Hindustan Times',
    countries: ['IN'],
    url: (country, category) =>
      HT_CATEGORY[category] ?? googleNews(country, category, 'hindustantimes.com'),
  },
  {
    sourceId: 'thehindu',
    sourceName: 'The Hindu',
    countries: ['IN'],
    url: (country, category) =>
      HINDU_CATEGORY[category] ?? googleNews(country, category, 'thehindu.com'),
  },
  {
    sourceId: 'ie',
    sourceName: 'Indian Express',
    countries: ['IN'],
    url: (_country, category) => IE_CATEGORY[category] ?? null,
  },
  {
    sourceId: 'ndtv',
    sourceName: 'NDTV',
    countries: ['IN'],
    url: (_country, category) => NDTV_CATEGORY[category] ?? null,
  },
  // ── Singapore ──
  {
    sourceId: 'cna',
    sourceName: 'CNA',
    countries: ['SG'],
    url: (_country, category) => CNA_CATEGORY[category] ?? null,
  },
  {
    sourceId: 'straitstimes',
    sourceName: 'The Straits Times',
    countries: ['SG'],
    url: (_country, category) => ST_CATEGORY[category] ?? null,
  },
  // ── 2026-06 expansion (US, AE locals, India, tech verticals) ──
  ...EXTRA_SOURCES,
  ...BALANCE_SOURCES,
];

export { googleNewsSearch };

/** Sources relevant to a country: global sources plus that country's locals. */
export function sourcesFor(country: CountryCode): readonly FeedSource[] {
  return SOURCES.filter(
    (s) => s.countries === 'all' || s.countries.includes(country),
  );
}
