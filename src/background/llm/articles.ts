import type { Article, CitedSource, ProviderId, StoryCluster } from '../../shared/contracts';

/** Renders a story's articles into the numbered block prompts use, within each provider's budget. */

/** Empty map = snippet-only mode (deep fetch off/unavailable). */
export type ArticleBodies = ReadonlyMap<string, string>;

const NO_BODIES: ArticleBodies = new Map();

/**
 * Per-provider prompt size budget. Cloud models get the full prompt; Chrome's
 * on-device Nano has a context window measured in a few thousand tokens, so it
 * gets fewer articles, clipped snippets, short excerpts, and a hard ceiling on
 * the fenced block. Degrading here (rather than letting the provider reject the
 * prompt) keeps every feature working on the free model, just with less input.
 */
export interface PromptLimits {
  readonly maxArticles: number;
  readonly maxSnippetChars: number;
  readonly maxExcerptChars: number;
  /** Hard ceiling on the fenced article block, in characters (~chars/4 tokens). */
  readonly maxBlockChars: number;
  readonly maxClusters: number;
}

export const DEFAULT_LIMITS: PromptLimits = {
  maxArticles: 12,
  maxSnippetChars: Number.POSITIVE_INFINITY,
  maxExcerptChars: Number.POSITIVE_INFINITY,
  maxBlockChars: Number.POSITIVE_INFINITY,
  maxClusters: 8,
};

/**
 * ~5k chars ≈ 1.2k tokens of article data, leaving room for the system prompt,
 * the JSON schema, and the model's own output inside Nano's window.
 */
export const NANO_LIMITS: PromptLimits = {
  maxArticles: 5,
  maxSnippetChars: 220,
  maxExcerptChars: 500,
  maxBlockChars: 5_000,
  maxClusters: 4,
};

export function limitsFor(provider: ProviderId): PromptLimits {
  return provider === 'nano' ? NANO_LIMITS : DEFAULT_LIMITS;
}

export function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  return max <= 1 ? '' : `${text.slice(0, max - 1)}…`;
}

/** One article per outlet before any second one, so a cut keeps the widest range. */
function byOutlet(articles: readonly Article[]): readonly Article[] {
  const seen = new Set<string>();
  const first: Article[] = [];
  const repeat: Article[] = [];
  for (const a of articles) {
    const name = a.sourceName.trim().toLowerCase();
    (seen.has(name) ? repeat : first).push(a);
    seen.add(name);
  }
  return [...first, ...repeat];
}

function renderArticles(
  articles: readonly Article[],
  bodies: ArticleBodies,
  limits: PromptLimits,
  withExcerpts: boolean,
): string {
  // A lone article is the whole story, so its text may use most of the budget.
  const excerptChars = articles.length === 1 ? Math.max(limits.maxExcerptChars, limits.maxBlockChars * 0.8) : limits.maxExcerptChars;
  return articles
    .map((a, i) => {
      const snippet = a.snippet ? ` — ${clip(a.snippet, limits.maxSnippetChars)}` : '';
      const body = withExcerpts ? bodies.get(a.id) : undefined;
      const excerpt = body ? `\n    EXCERPT: ${clip(body, excerptChars)}` : '';
      return `[${i + 1}] (${a.sourceName}) ${a.title}${snippet}${excerpt}`;
    })
    .join('\n');
}

export interface ArticlePrompt {
  readonly block: string;
  /** The articles in the block, in order: [n] in the output is entry n-1. */
  readonly sources: readonly CitedSource[];
}

/**
 * Render the article block within the provider's budget. Degrades in the order
 * that costs the least information: clip snippets/excerpts, then drop excerpts
 * entirely, then drop trailing articles — always keeping at least one.
 */
export function articlePrompt(
  cluster: StoryCluster,
  bodies: ArticleBodies = NO_BODIES,
  limits: PromptLimits = DEFAULT_LIMITS,
): ArticlePrompt {
  let used = byOutlet(cluster.articles).slice(0, limits.maxArticles);
  let block = renderArticles(used, bodies, limits, true);
  if (block.length > limits.maxBlockChars) block = renderArticles(used, bodies, limits, false);
  while (block.length > limits.maxBlockChars && used.length > 1) {
    used = used.slice(0, -1);
    block = renderArticles(used, bodies, limits, false);
  }
  return { block, sources: used.map(({ title, url, sourceName }) => ({ title, url, sourceName })) };
}
