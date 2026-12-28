import type { Category, CountryCode } from '../../shared/contracts';

/**
 * Google News RSS URL builders, shared by the source registry (proxy sources
 * like CNN/Reuters that lack native feeds) and free-text search.
 */

const GOOGLE_NEWS = 'https://news.google.com/rss';

const GN_LANG: Record<CountryCode, { hl: string; gl: string; ceid: string }> = {
  IN: { hl: 'en-IN', gl: 'IN', ceid: 'IN:en' },
  US: { hl: 'en-US', gl: 'US', ceid: 'US:en' },
  GB: { hl: 'en-GB', gl: 'GB', ceid: 'GB:en' },
  AU: { hl: 'en-AU', gl: 'AU', ceid: 'AU:en' },
  SG: { hl: 'en-SG', gl: 'SG', ceid: 'SG:en' },
  AE: { hl: 'en-AE', gl: 'AE', ceid: 'AE:en' },
  CA: { hl: 'en-CA', gl: 'CA', ceid: 'CA:en' },
  IE: { hl: 'en-IE', gl: 'IE', ceid: 'IE:en' },
  // Non-English editions: proxied wires (CNN/Reuters) stay English via site:,
  // but the edition is localized so surfaced stories match the country.
  DE: { hl: 'de', gl: 'DE', ceid: 'DE:de' },
  FR: { hl: 'fr', gl: 'FR', ceid: 'FR:fr' },
  // Japan's native locals are English (Japan Times/Nikkei/Japan Today), so keep
  // the Google News edition English-in-Japan for consistency.
  JP: { hl: 'en-JP', gl: 'JP', ceid: 'JP:en' },
  BR: { hl: 'pt-BR', gl: 'BR', ceid: 'BR:pt-419' },
  ZA: { hl: 'en-ZA', gl: 'ZA', ceid: 'ZA:en' },
  GLOBAL: { hl: 'en-US', gl: 'US', ceid: 'US:en' },
};

/**
 * Category search term injected into Google-News-scoped queries. `top` has no
 * term — the only category that legitimately maps to a publisher's general
 * feed. Every other category MUST carry a term so the query is specific.
 */
const CATEGORY_TERMS: Record<Category, string> = {
  top: '',
  tech: 'technology',
  business: 'business',
  finance: 'markets',
  politics: 'politics',
  sports: 'sports',
  world: 'world',
};

/**
 * Google News orders by relevance and will return years-old pages, which then
 * crowd out today's because a feed is read only to a fixed length.
 */
const RECENT_TOP = 'when:2d';
const RECENT = 'when:7d';

/** Build the country-scoped (hl/gl/ceid) params shared by all Google News URLs. */
function localeParams(country: CountryCode): URLSearchParams {
  const loc = GN_LANG[country];
  return new URLSearchParams({ hl: loc.hl, gl: loc.gl, ceid: loc.ceid });
}

/**
 * Build a Google News RSS URL scoped to a publisher domain AND category term.
 *
 * - `top` + no domain → the country's general top feed (the ONE allowed
 *   "home feed" case, used only by the dedicated top-feed source).
 * - any other category → a `site:<domain> <term>` search, so the feed is both
 *   publisher- and category-specific.
 */
export function googleNews(
  country: CountryCode,
  category: Category,
  siteDomain?: string,
): string | null {
  const term = CATEGORY_TERMS[category];
  if (category === 'top') {
    if (siteDomain) {
      const search = localeParams(country);
      search.set('q', `site:${siteDomain} ${RECENT_TOP}`);
      return `${GOOGLE_NEWS}/search?${search.toString()}`;
    }
    return `${GOOGLE_NEWS}?${localeParams(country).toString()}`;
  }
  const queryParts = [term];
  if (siteDomain) queryParts.push(`site:${siteDomain}`);
  queryParts.push(RECENT);
  const search = localeParams(country);
  search.set('q', queryParts.join(' '));
  return `${GOOGLE_NEWS}/search?${search.toString()}`;
}

/** Build a Google News search RSS URL for an arbitrary user query, past 7 days only. */
export function googleNewsSearch(query: string, country: CountryCode): string {
  const params = localeParams(country);
  params.set('q', `${query} ${RECENT}`);
  return `${GOOGLE_NEWS}/search?${params.toString()}`;
}
