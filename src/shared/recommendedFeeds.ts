/**
 * Curated optional feeds offered by the setup step. Every URL was verified live
 * and recently updated (2026-11). The AI may only pick ids from this list —
 * it never invents URLs — and each pick is still fetch-validated on add
 * (feeds/custom.ts). `tags` drive the keyless keyword fallback.
 */

export interface RecommendedFeed {
  readonly id: string;
  readonly name: string;
  readonly url: string;
  readonly tags: readonly string[];
}

export const RECOMMENDED_FEEDS: readonly RecommendedFeed[] = [
  // Engineering deep dives (tech-blog profile)
  { id: 'cloudflare', name: 'Cloudflare Blog', url: 'https://blog.cloudflare.com/rss/', tags: ['engineering', 'networking', 'security', 'infrastructure', 'web'] },
  { id: 'github-eng', name: 'GitHub Engineering', url: 'https://github.blog/engineering/feed/', tags: ['engineering', 'developer', 'open source', 'devops'] },
  { id: 'netflix-tech', name: 'Netflix Tech Blog', url: 'https://netflixtechblog.com/feed', tags: ['engineering', 'distributed systems', 'data', 'streaming'] },
  { id: 'meta-eng', name: 'Engineering at Meta', url: 'https://engineering.fb.com/feed/', tags: ['engineering', 'infrastructure', 'ai', 'mobile'] },
  { id: 'aws-news', name: 'AWS News Blog', url: 'https://aws.amazon.com/blogs/aws/feed/', tags: ['cloud', 'aws', 'devops', 'infrastructure'] },
  { id: 'fowler', name: 'Martin Fowler', url: 'https://martinfowler.com/feed.atom', tags: ['software design', 'architecture', 'engineering', 'agile'] },
  // AI (tech-news / ai-creator profiles)
  { id: 'simonw', name: 'Simon Willison', url: 'https://simonwillison.net/atom/everything/', tags: ['ai', 'llm', 'developer', 'python', 'open source'] },
  { id: 'openai', name: 'OpenAI News', url: 'https://openai.com/news/rss.xml', tags: ['ai', 'llm', 'openai', 'research'] },
  { id: 'google-ai', name: 'Google AI Blog', url: 'https://blog.google/technology/ai/rss/', tags: ['ai', 'google', 'research', 'llm'] },
  { id: 'deepmind', name: 'Google DeepMind', url: 'https://deepmind.google/blog/rss.xml', tags: ['ai', 'research', 'science'] },
  { id: 'huggingface', name: 'Hugging Face Blog', url: 'https://huggingface.co/blog/feed.xml', tags: ['ai', 'machine learning', 'open source', 'llm'] },
  { id: 'mit-ai', name: 'MIT Technology Review — AI', url: 'https://www.technologyreview.com/topic/artificial-intelligence/feed', tags: ['ai', 'policy', 'research', 'tech news'] },
  { id: 'importai', name: 'Import AI', url: 'https://importai.substack.com/feed', tags: ['ai', 'research', 'policy', 'newsletter'] },
  // Security
  { id: 'krebs', name: 'Krebs on Security', url: 'https://krebsonsecurity.com/feed/', tags: ['security', 'cybercrime', 'privacy'] },
  { id: 'thehackernews', name: 'The Hacker News', url: 'https://feeds.feedburner.com/TheHackersNews', tags: ['security', 'vulnerabilities', 'malware', 'cyber'] },
  // Finance (finance-news profile)
  { id: 'fed', name: 'Federal Reserve press releases', url: 'https://www.federalreserve.gov/feeds/press_all.xml', tags: ['finance', 'central bank', 'interest rates', 'us economy', 'monetary policy'] },
  { id: 'ecb', name: 'European Central Bank press', url: 'https://www.ecb.europa.eu/rss/press.html', tags: ['finance', 'central bank', 'interest rates', 'europe', 'monetary policy'] },
  { id: 'marketwatch', name: 'MarketWatch', url: 'https://feeds.content.dowjones.io/public/rss/mw_topstories', tags: ['finance', 'markets', 'stocks', 'investing'] },
  { id: 'et-markets', name: 'Economic Times Markets', url: 'https://economictimes.indiatimes.com/markets/rssfeeds/1977021501.cms', tags: ['finance', 'markets', 'india', 'stocks', 'sensex'] },
  // Science
  { id: 'nasa', name: 'NASA news releases', url: 'https://www.nasa.gov/news-release/feed/', tags: ['space', 'science', 'nasa'] },
  { id: 'nature', name: 'Nature', url: 'https://www.nature.com/nature.rss', tags: ['science', 'research', 'climate', 'biology'] },
];

const BY_ID = new Map(RECOMMENDED_FEEDS.map((f) => [f.id, f]));

export function recommendedFeed(id: string): RecommendedFeed | undefined {
  return BY_ID.get(id);
}
