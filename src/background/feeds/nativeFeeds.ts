import type { Category } from '../../shared/contracts';

/**
 * Native per-category RSS catalogs, one map per publisher. Every URL here was
 * verified live (2026-06) — dead or empty endpoints are deliberately omitted
 * rather than guessed (NYT sports: empty feed;
 * Straits Times tech: 400). Categories absent from a map resolve to null in
 * the registry — never a silent fallback to a home feed.
 *
 * Native feeds carry real publisher article URLs, unlike the Google News
 * proxy whose links are news.google.com redirects — prefer native always.
 */

export const BBC_CATEGORY: Partial<Record<Category, string>> = {
  top: 'https://feeds.bbci.co.uk/news/rss.xml',
  tech: 'https://feeds.bbci.co.uk/news/technology/rss.xml',
  business: 'https://feeds.bbci.co.uk/news/business/rss.xml',
  finance: 'https://feeds.bbci.co.uk/news/business/economy/rss.xml',
  politics: 'https://feeds.bbci.co.uk/news/politics/rss.xml',
  world: 'https://feeds.bbci.co.uk/news/world/rss.xml',
  sports: 'https://feeds.bbci.co.uk/sport/rss.xml',
};

/**
 * TOI top stories. Not an rssfeeds/<id>.cms section: the old top id 1221656
 * still returns 200 but froze in Oct 2022 (caught by the freshness gate).
 */
export const TOI_TOP_URL = 'https://timesofindia.indiatimes.com/rssfeedstopstories.cms';

/** TOI rssfeeds/<id>.cms — known-stable section ids only (no politics feed). */
export const TOI_FEED_IDS: Partial<Record<Category, string>> = {
  tech: '66949542',
  business: '1898055',
  sports: '4719148',
  world: '296589292',
};

export const HT_CATEGORY: Partial<Record<Category, string>> = {
  top: 'https://www.hindustantimes.com/feeds/rss/latest/rssfeed.xml',
  tech: 'https://www.hindustantimes.com/feeds/rss/technology/rssfeed.xml',
  business: 'https://www.hindustantimes.com/feeds/rss/business/rssfeed.xml',
  sports: 'https://www.hindustantimes.com/feeds/rss/sports/rssfeed.xml',
  world: 'https://www.hindustantimes.com/feeds/rss/world-news/rssfeed.xml',
  // politics: no stable native HT politics feed — Google News fallback.
};

export const HINDU_CATEGORY: Partial<Record<Category, string>> = {
  top: 'https://www.thehindu.com/news/feeder/default.rss',
  tech: 'https://www.thehindu.com/sci-tech/technology/feeder/default.rss',
  business: 'https://www.thehindu.com/business/feeder/default.rss',
  sports: 'https://www.thehindu.com/sport/feeder/default.rss',
  world: 'https://www.thehindu.com/news/international/feeder/default.rss',
  // politics: no standalone feeder — Google News fallback.
};

/** WordPress section feeds; `top` is the home feed (legitimate for top only). */
export const IE_CATEGORY: Partial<Record<Category, string>> = {
  top: 'https://indianexpress.com/feed/',
  tech: 'https://indianexpress.com/section/technology/feed/',
  business: 'https://indianexpress.com/section/business/feed/',
  politics: 'https://indianexpress.com/section/political-pulse/feed/',
  sports: 'https://indianexpress.com/section/sports/feed/',
  world: 'https://indianexpress.com/section/world/feed/',
};

export const NDTV_CATEGORY: Partial<Record<Category, string>> = {
  top: 'https://feeds.feedburner.com/ndtvnews-top-stories',
  tech: 'https://feeds.feedburner.com/gadgets360-latest',
  business: 'https://feeds.feedburner.com/ndtvprofit-latest',
  sports: 'https://feeds.feedburner.com/ndtvsports-latest',
  world: 'https://feeds.feedburner.com/ndtvnews-world-news',
};

/** NYT sports feed is empty (sports desk moved to The Athletic) — omitted. */
export const NYT_CATEGORY: Partial<Record<Category, string>> = {
  top: 'https://rss.nytimes.com/services/xml/rss/nyt/HomePage.xml',
  tech: 'https://rss.nytimes.com/services/xml/rss/nyt/Technology.xml',
  business: 'https://rss.nytimes.com/services/xml/rss/nyt/Business.xml',
  finance: 'https://rss.nytimes.com/services/xml/rss/nyt/Economy.xml',
  politics: 'https://rss.nytimes.com/services/xml/rss/nyt/Politics.xml',
  world: 'https://rss.nytimes.com/services/xml/rss/nyt/World.xml',
};

/**
 * WSJ moved to feeds.content.dowjones.io; the old feeds.a.dj.com URLs still
 * return 200 but froze in Jan 2025 (caught 2026-11 — hence the freshness gate
 * in scripts/check-feeds.mjs). The new host also serves a working politics feed.
 */
export const WSJ_CATEGORY: Partial<Record<Category, string>> = {
  top: 'https://feeds.content.dowjones.io/public/rss/RSSWorldNews',
  tech: 'https://feeds.content.dowjones.io/public/rss/RSSWSJD',
  business: 'https://feeds.content.dowjones.io/public/rss/WSJcomUSBusiness',
  finance: 'https://feeds.content.dowjones.io/public/rss/RSSMarketsMain',
  politics: 'https://feeds.content.dowjones.io/public/rss/socialpoliticsfeed',
};

/** Category paths are edition-neutral; `top` is edition-specific (see registry). */
export const GUARDIAN_CATEGORY: Partial<Record<Category, string>> = {
  tech: 'https://www.theguardian.com/uk/technology/rss',
  business: 'https://www.theguardian.com/uk/business/rss',
  politics: 'https://www.theguardian.com/politics/rss',
  sports: 'https://www.theguardian.com/uk/sport/rss',
  world: 'https://www.theguardian.com/world/rss',
};

// Sydney Morning Herald feeds (www.smh.com.au/rss/*.xml) were dropped 2026-07:
// they time out / connection-reset from every region tested. Removed rather
// than kept as guesses — see the HARD RULE in sources.ts.

export const ABC_AU_CATEGORY: Partial<Record<Category, string>> = {
  top: 'https://www.abc.net.au/news/feed/51120/rss.xml',
};

export const CNA_CATEGORY: Partial<Record<Category, string>> = {
  top: 'https://www.channelnewsasia.com/api/v1/rss-outbound-feed?_format=xml',
};

/** Straits Times tech feed returns 400 — omitted. */
export const ST_CATEGORY: Partial<Record<Category, string>> = {
  top: 'https://www.straitstimes.com/news/singapore/rss.xml',
  business: 'https://www.straitstimes.com/news/business/rss.xml',
  sports: 'https://www.straitstimes.com/news/sport/rss.xml',
  world: 'https://www.straitstimes.com/news/world/rss.xml',
};

export const ALJAZEERA_CATEGORY: Partial<Record<Category, string>> = {
  top: 'https://www.aljazeera.com/xml/rss/all.xml',
};

/** DW publishes region feeds, not topic feeds: en-all → top, en-eu → world. */
export const DW_CATEGORY: Partial<Record<Category, string>> = {
  top: 'https://rss.dw.com/rdf/rss-en-all',
  world: 'https://rss.dw.com/rdf/rss-en-eu',
};

/** NPR topic-id feeds (feeds.npr.org/<id>/rss.xml) — all verified live 2026-06. */
export const NPR_CATEGORY: Partial<Record<Category, string>> = {
  top: 'https://feeds.npr.org/1001/rss.xml',
  world: 'https://feeds.npr.org/1004/rss.xml',
  business: 'https://feeds.npr.org/1006/rss.xml',
  politics: 'https://feeds.npr.org/1014/rss.xml',
  tech: 'https://feeds.npr.org/1019/rss.xml',
};

/** Politico is politics-only; www.politico.com/rss/* returns 403 — use rss host. */
export const POLITICO_CATEGORY: Partial<Record<Category, string>> = {
  politics: 'https://rss.politico.com/politics-news.xml',
};

/** CNBC combinedcms ids: 100003114 top, 19854910 tech, 10001147 business. */
export const CNBC_CATEGORY: Partial<Record<Category, string>> = {
  top: 'https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=100003114',
  tech: 'https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=19854910',
  business: 'https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=10001147',
  finance: 'https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=10000664',
};

export const ESPN_CATEGORY: Partial<Record<Category, string>> = {
  sports: 'https://www.espn.com/espn/rss/news',
};

/**
 * The National (UAE, Arc Publishing outbound feeds). Only `top` and `business`
 * return items; uae/world category feeds respond 200 with zero entries — omitted.
 */
export const NATIONAL_AE_CATEGORY: Partial<Record<Category, string>> = {
  top: 'https://www.thenationalnews.com/arc/outboundfeeds/rss/?outputType=xml',
  business: 'https://www.thenationalnews.com/arc/outboundfeeds/rss/category/business/?outputType=xml',
};

/** Arabian Business (UAE) is a business publication — business category only. */
export const ARABIAN_BUSINESS_CATEGORY: Partial<Record<Category, string>> = {
  business: 'https://www.arabianbusiness.com/feed',
};

/** LiveMint section feeds; politics/sports have no stable native feed. */
export const LIVEMINT_CATEGORY: Partial<Record<Category, string>> = {
  top: 'https://www.livemint.com/rss/news',
  business: 'https://www.livemint.com/rss/companies',
  finance: 'https://www.livemint.com/rss/markets',
  tech: 'https://www.livemint.com/rss/technology',
};

/** Scroll.in publishes one firehose feed via FeedBurner — top only. */
export const SCROLL_CATEGORY: Partial<Record<Category, string>> = {
  top: 'https://feeds.feedburner.com/ScrollinArticles.rss',
};

/** Tech verticals — single-topic publishers, mapped to `tech` only. */
export const TECHCRUNCH_CATEGORY: Partial<Record<Category, string>> = {
  tech: 'https://techcrunch.com/feed/',
};
export const VERGE_CATEGORY: Partial<Record<Category, string>> = {
  tech: 'https://www.theverge.com/rss/index.xml',
};
export const ARSTECHNICA_CATEGORY: Partial<Record<Category, string>> = {
  tech: 'https://feeds.arstechnica.com/arstechnica/index',
};
export const HACKERNEWS_CATEGORY: Partial<Record<Category, string>> = {
  tech: 'https://hnrss.org/frontpage',
};

// ── 2026-07 expansion: CA, IE, DE, FR, JP, BR, ZA (all URLs verified live) ──

/** CBC webfeed catalogue — the fullest of the new sources (all six categories). */
export const CBC_CATEGORY: Partial<Record<Category, string>> = {
  top: 'https://www.cbc.ca/webfeed/rss/rss-topstories',
  tech: 'https://www.cbc.ca/webfeed/rss/rss-technology',
  business: 'https://www.cbc.ca/webfeed/rss/rss-business',
  politics: 'https://www.cbc.ca/webfeed/rss/rss-politics',
  sports: 'https://www.cbc.ca/webfeed/rss/rss-sports',
  world: 'https://www.cbc.ca/webfeed/rss/rss-world',
};

/** Global News (Canada) WordPress section feeds; no tech/sports feed. */
export const GLOBALNEWS_CATEGORY: Partial<Record<Category, string>> = {
  top: 'https://globalnews.ca/feed/',
  business: 'https://globalnews.ca/money/feed/',
  politics: 'https://globalnews.ca/politics/feed/',
  world: 'https://globalnews.ca/world/feed/',
};

/** RTÉ (Ireland); rss/world.xml 404s — world left to global sources. */
export const RTE_CATEGORY: Partial<Record<Category, string>> = {
  top: 'https://www.rte.ie/rss/news.xml',
  business: 'https://www.rte.ie/rss/business.xml',
};

/** The Irish Times cmlink firehose — top only. */
export const IRISHTIMES_CATEGORY: Partial<Record<Category, string>> = {
  top: 'https://www.irishtimes.com/cmlink/news-1.1319192',
};

/** TheJournal.ie WordPress firehose — top only. */
export const THEJOURNAL_CATEGORY: Partial<Record<Category, string>> = {
  top: 'https://www.thejournal.ie/feed/',
};

/** Der Spiegel; international feed is English and world-focused. */
export const SPIEGEL_CATEGORY: Partial<Record<Category, string>> = {
  top: 'https://www.spiegel.de/schlagzeilen/tops/index.rss',
  world: 'https://www.spiegel.de/international/index.rss',
};

/** Tagesschau (Germany) single firehose — top only. */
export const TAGESSCHAU_CATEGORY: Partial<Record<Category, string>> = {
  top: 'https://www.tagesschau.de/index~rss2.xml',
};

/** Die Zeit (Germany) single firehose — top only. */
export const ZEIT_CATEGORY: Partial<Record<Category, string>> = {
  top: 'https://newsfeed.zeit.de/index',
};

/** France 24 English edition firehose — top only. */
export const FRANCE24_CATEGORY: Partial<Record<Category, string>> = {
  top: 'https://www.france24.com/en/rss',
};

/** Le Monde (France) front-page feed — top only. */
export const LEMONDE_CATEGORY: Partial<Record<Category, string>> = {
  top: 'https://www.lemonde.fr/rss/une.xml',
};

/** Libération (France) Arc outbound feed — top only. */
export const LIBERATION_CATEGORY: Partial<Record<Category, string>> = {
  top: 'https://www.liberation.fr/arc/outboundfeeds/rss/?outputType=xml',
};

/** The Japan Times (English); section feeds 403 — top only. */
export const JAPANTIMES_CATEGORY: Partial<Record<Category, string>> = {
  top: 'https://www.japantimes.co.jp/feed/',
};

/** Nikkei Asia (English) firehose — top only. */
export const NIKKEI_CATEGORY: Partial<Record<Category, string>> = {
  top: 'https://asia.nikkei.com/rss/feed/nar',
};

/** Japan Today (English) firehose — top only. */
export const JAPANTODAY_CATEGORY: Partial<Record<Category, string>> = {
  top: 'https://japantoday.com/feed',
};

/** Folha de S.Paulo (Brazil, Portuguese) section feeds — the richest BR source. */
export const FOLHA_CATEGORY: Partial<Record<Category, string>> = {
  top: 'https://feeds.folha.uol.com.br/emcimadahora/rss091.xml',
  tech: 'https://feeds.folha.uol.com.br/tec/rss091.xml',
  business: 'https://feeds.folha.uol.com.br/mercado/rss091.xml',
  politics: 'https://feeds.folha.uol.com.br/poder/rss091.xml',
  world: 'https://feeds.folha.uol.com.br/mundo/rss091.xml',
};

/**
 * Agência Brasil (public broadcaster) latest-news feed — top only. The old
 * /rss.xml firehose froze in Aug 2023.
 */
export const AGENCIABRASIL_CATEGORY: Partial<Record<Category, string>> = {
  top: 'https://agenciabrasil.ebc.com.br/rss/ultimasnoticias/feed.xml',
};

/**
 * News24 (South Africa) via the capi24 feed host; sports feed is empty.
 * No top feed: TopStories returns zero items and every alternative tried
 * (feeds.news24.com, news24/News) is empty too (2026-11). fin24/Economy froze
 * in May 2025 — business now uses news24/business.
 * SABC News was evaluated but dropped 2026-07: sabcnews.com/sabcnews/feed
 * consistently returns HTTP 503 to automated clients under both header
 * profiles — a hard block, not a transient outage. News24 covers ZA.
 */
export const NEWS24_CATEGORY: Partial<Record<Category, string>> = {
  business: 'https://feeds.capi24.com/v1/Search/articles/news24/business/rss',
  politics: 'https://feeds.capi24.com/v1/Search/articles/news24/Politics/rss',
  world: 'https://feeds.capi24.com/v1/Search/articles/news24/World/rss',
};
