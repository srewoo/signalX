import type { ProfileId, StoryCluster } from '../../shared/contracts';

/**
 * Content profiles (adapted from Horizon's profile system). A profile is a set
 * of editorial rules for one kind of story:
 *   - match:      does this cluster belong to the profile? Deterministic
 *                 lexicon/source rules — no LLM call, so it also works for
 *                 search results and on every provider.
 *   - analysis:   the 0–10 importance rubric. Scored inside the SAME summary
 *                 call (one extra JSON field), never a separate request.
 *   - enrichment: what each summary section should contain for this profile.
 * `ai-creator` describes a reader intent, not a content type, so it is never
 * auto-matched — only chosen explicitly in Preferences.
 */

export interface Profile {
  readonly id: ProfileId;
  readonly analysis: string;
  readonly enrichment: string;
}

const RUBRIC_TAIL =
  'Score 0-2 for noise or pure promotion. Do not reward hype or exaggerated headlines.';

export const PROFILES: Readonly<Record<ProfileId, Profile>> = {
  general: {
    id: 'general',
    analysis:
      'Rate importance for a general news reader: 9-10 historic or affecting very many people; ' +
      '7-8 major national/international development; 5-6 notable but limited reach; 3-4 routine. ' +
      RUBRIC_TAIL,
    enrichment: '',
  },
  'tech-news': {
    id: 'tech-news',
    analysis:
      'Rate importance for readers in software, AI, and the tech industry: 9-10 paradigm shift or ' +
      'major release of widely used technology; 7-8 important development, deep technical detail, ' +
      'or valuable tool; 5-6 incremental or niche; 3-4 routine update. ' + RUBRIC_TAIL,
    enrichment:
      'Profile: tech news. "whatHappened" leads with what actually changed and for whom, with ' +
      'concrete names, versions, numbers, availability, or compatibility conditions. ' +
      '"whatHappensNext" states one concrete, evidence-supported impact on users, developers, or ' +
      'organizations (an action or compatibility concern when supported), not a broad trend.',
  },
  'tech-blog': {
    id: 'tech-blog',
    analysis:
      'Rate value for engineers: 9-10 novel technique or hard-won lesson with evidence; 7-8 clear ' +
      'deep dive with reusable insight; 5-6 solid tutorial; 3-4 shallow or well-known. ' +
      RUBRIC_TAIL,
    enrichment:
      'Profile: engineering write-up. "whatHappened" explains the background and the problem being ' +
      'solved. "keyEvents" lists the approach: key design choices, mechanisms, and trade-offs. ' +
      '"whatHappensNext" gives practical takeaways a reader could apply, only as the sources support.',
  },
  'ai-creator': {
    id: 'ai-creator',
    analysis:
      'Rate usefulness for someone creating content about AI: 9-10 major, timely story audiences ' +
      'will ask about; 7-8 strong hook with clear substance; 5-6 niche angle; 3-4 stale. ' +
      RUBRIC_TAIL,
    enrichment:
      'Profile: AI content creator. "whatHappened" is an accurate plain-language summary. ' +
      '"keyEvents" lists timely, verifiable hooks drawn from the sources. "whatHappensNext" offers ' +
      '2-3 grounded content angles (explainer, comparison, reaction) — never invent claims to make ' +
      'an angle work.',
  },
  'finance-news': {
    id: 'finance-news',
    analysis:
      'Rate importance for investors and finance readers: 9-10 market-wide shock or major policy ' +
      'move; 7-8 significant company, sector, or macro development; 5-6 notable single-company ' +
      'news; 3-4 routine market chatter. ' + RUBRIC_TAIL,
    enrichment:
      'Profile: finance news. "whatHappened" states what moved and why, with the exact figures ' +
      'given (prices, % moves, rates, results vs estimates, tickers). Separate reported data from ' +
      'forecasts and analyst opinion, attributing the latter. "whatHappensNext" lists scheduled ' +
      'catalysts or risks the sources mention. Never give investment advice.',
  },
};

const FINANCE_TERMS = [
  'stock', 'stocks', 'shares', 'market', 'markets', 'sensex', 'nifty', 'nasdaq', 'dow',
  's&p', 'earnings', 'revenue', 'profit', 'ipo', 'bond', 'bonds', 'yield', 'yields',
  'inflation', 'rate cut', 'rate hike', 'interest rate', 'fed', 'rbi', 'ecb', 'central bank',
  'gdp', 'bitcoin', 'crypto', 'dividend', 'investors', 'wall street', 'rupee', 'dollar',
  'tariff', 'recession', 'economy',
];

const TECH_TERMS = [
  'ai', 'software', 'app', 'apple', 'google', 'microsoft', 'openai', 'anthropic', 'nvidia',
  'chip', 'chips', 'semiconductor', 'startup', 'cyber', 'hack', 'hackers', 'data breach',
  'smartphone', 'iphone', 'android', 'cloud', 'llm', 'chatbot', 'open source', 'developer',
  'robot', 'quantum',
];

const TECH_SOURCES = new Set(['techcrunch', 'theverge', 'arstechnica', 'hackernews']);
const BLOG_URL_RE = /\/\/(?:blog|engineering)\.|\/(?:blog|engineering)\//i;

// Whole-word matchers (terms contain only letters, spaces and '&' — no regex
// metacharacters), compiled once.
const wordRes = (terms: readonly string[]): readonly RegExp[] =>
  terms.map((t) => new RegExp(`(?:^|[^\\p{L}\\p{N}])${t}(?:$|[^\\p{L}\\p{N}])`, 'u'));
const FINANCE_RES = wordRes(FINANCE_TERMS);
const TECH_RES = wordRes(TECH_TERMS);

/** Number of distinct terms present. */
function hits(text: string, res: readonly RegExp[]): number {
  return res.reduce((n, re) => (re.test(text) ? n + 1 : n), 0);
}

/** Pick the auto-matched profile for a cluster. Pure and deterministic. */
export function matchProfile(cluster: StoryCluster): ProfileId {
  const text = cluster.articles.map((a) => a.title).concat(cluster.headline).join(' \n ').toLowerCase();
  if (hits(text, FINANCE_RES) >= 2) return 'finance-news';
  const arts = cluster.articles;
  if (arts.length > 0 && arts.every((a) => a.sourceId === 'hackernews' || BLOG_URL_RE.test(a.url))) {
    return 'tech-blog';
  }
  if (arts.some((a) => TECH_SOURCES.has(a.sourceId)) || hits(text, TECH_RES) >= 2) return 'tech-news';
  return 'general';
}

/** The user's explicit choice wins; 'auto' falls through to matching. */
export function resolveProfile(cluster: StoryCluster, pref: ProfileId | 'auto'): Profile {
  return PROFILES[pref === 'auto' ? matchProfile(cluster) : pref];
}
