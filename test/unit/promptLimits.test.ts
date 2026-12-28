import { describe, it, expect } from 'vitest';
import {
  articlePrompt,
  DEFAULT_LIMITS,
  limitsFor,
  NANO_LIMITS,
  type PromptLimits,
} from '../../src/background/llm/articles';
import { buildSummaryPrompt } from '../../src/background/llm/prompts';
import type { ArticleBodies } from '../../src/background/llm/articles';
import type { Article, StoryCluster } from '../../src/shared/contracts';

function article(id: string, snippet?: string): Article {
  return {
    id,
    title: `Headline ${id}`,
    url: `https://example.com/${id}`,
    sourceId: id,
    sourceName: `Source ${id}`,
    publishedAt: '2026-06-03T12:00:00.000Z',
    ...(snippet ? { snippet } : {}),
  };
}

function cluster(count: number, snippet?: string): StoryCluster {
  return {
    id: 'c1',
    headline: 'A story',
    newestAt: '2026-06-03T12:00:00.000Z',
    articles: Array.from({ length: count }, (_, i) => article(`a${i}`, snippet)),
  };
}

const bodies = (ids: readonly string[], size: number): ReadonlyMap<string, string> =>
  new Map(ids.map((id) => [id, 'x'.repeat(size)]));

describe('limitsFor', () => {
  it('gives Chrome Nano the tight budget and everyone else the full one', () => {
    expect(limitsFor('nano')).toBe(NANO_LIMITS);
    for (const p of ['openai', 'anthropic', 'gemini', 'openrouter', 'ollama'] as const) {
      expect(limitsFor(p)).toBe(DEFAULT_LIMITS);
    }
  });
});

const articleBlock = (c: StoryCluster, b?: ArticleBodies, l?: PromptLimits): string => articlePrompt(c, b, l).block;

describe('articlePrompt', () => {
  it('keeps all articles and full excerpts under the default (unbounded) limits', () => {
    const c = cluster(12, 'a snippet');
    const block = articleBlock(c, bodies(c.articles.map((a) => a.id), 4_000));
    expect(block.split('\n').filter((l) => l.startsWith('['))).toHaveLength(12);
    expect(block).toContain('EXCERPT:');
    expect(block.length).toBeGreaterThan(40_000);
  });

  it('caps the article count at the provider limit', () => {
    const block = articleBlock(cluster(12), new Map(), NANO_LIMITS);
    expect(block.split('\n').filter((l) => l.startsWith('['))).toHaveLength(NANO_LIMITS.maxArticles);
  });

  it('clips long snippets to the limit with an ellipsis', () => {
    const block = articleBlock(cluster(1, 'y'.repeat(1_000)), new Map(), NANO_LIMITS);
    expect(block).toContain('…');
    expect(block).not.toContain('y'.repeat(NANO_LIMITS.maxSnippetChars + 1));
  });

  it('clips excerpts to the limit rather than dropping them when it still fits', () => {
    const c = cluster(1);
    const block = articleBlock(c, bodies(['a0'], 5_000), NANO_LIMITS);
    expect(block).toContain('EXCERPT:');
    expect(block.length).toBeLessThanOrEqual(NANO_LIMITS.maxBlockChars);
  });

  it('drops excerpts before dropping articles when over the block ceiling', () => {
    const c = cluster(5);
    const limits: PromptLimits = { ...NANO_LIMITS, maxBlockChars: 400 };
    const block = articleBlock(c, bodies(c.articles.map((a) => a.id), 5_000), limits);
    expect(block).not.toContain('EXCERPT:');
    expect(block.split('\n').filter((l) => l.startsWith('['))).toHaveLength(5);
  });

  it('drops trailing articles when dropping excerpts is not enough', () => {
    const c = cluster(5);
    const limits: PromptLimits = { ...NANO_LIMITS, maxBlockChars: 80 };
    const block = articleBlock(c, new Map(), limits);
    const lines = block.split('\n').filter((l) => l.startsWith('['));
    expect(lines.length).toBeGreaterThanOrEqual(1);
    expect(lines.length).toBeLessThan(5);
  });

  it('always keeps at least one article, even if it exceeds the ceiling', () => {
    const c = cluster(3, 'z'.repeat(500));
    const block = articleBlock(c, new Map(), { ...NANO_LIMITS, maxBlockChars: 1 });
    expect(block.split('\n').filter((l) => l.startsWith('['))).toHaveLength(1);
  });
});

describe('articlePrompt sources', () => {
  it('lists one article per outlet first, so a cut keeps the widest range', () => {
    const base = cluster(6);
    const articles = base.articles.map((a, i) => ({ ...a, sourceName: i < 4 ? 'Same Wire' : `Other ${i}` }));
    const { sources } = articlePrompt({ ...base, articles }, undefined, { ...NANO_LIMITS, maxArticles: 3 });
    expect(sources.map((s) => s.sourceName)).toEqual(['Same Wire', 'Other 4', 'Other 5']);
  });

  it('numbers sources exactly as the block does, also after articles are dropped', () => {
    const { block, sources } = articlePrompt(cluster(5), undefined, { ...NANO_LIMITS, maxBlockChars: 80 });
    expect(block.split('\n')).toHaveLength(sources.length);
    sources.forEach((s, i) => expect(block.split('\n')[i]).toContain(`[${i + 1}] (${s.sourceName}) ${s.title}`));
  });

  it('gives a lone article most of the budget', () => {
    const block = articleBlock(cluster(1), bodies(['a0'], 5_000), NANO_LIMITS);
    expect(block.length).toBeGreaterThan(NANO_LIMITS.maxBlockChars * 0.75);
  });
});

describe('buildSummaryPrompt with limits', () => {
  it('produces a materially smaller prompt for Nano than for a cloud provider', () => {
    const c = cluster(10, 'a reasonably long snippet '.repeat(10));
    const b = bodies(c.articles.map((a) => a.id), 3_000);
    const cloud = buildSummaryPrompt(c, 'detailed', { bodies: b, limits: limitsFor('openai') });
    const nano = buildSummaryPrompt(c, 'detailed', { bodies: b, limits: limitsFor('nano') });
    expect(nano.user.length).toBeLessThan(cloud.user.length / 4);
    // Same instructions, except how many articles there are to cite.
    const anyCount = (s: string): string => s.replace(/\(1 to \d+\)/, '');
    expect(anyCount(nano.system)).toBe(anyCount(cloud.system));
  });
});
