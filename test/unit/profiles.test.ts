import { describe, it, expect } from 'vitest';
import { matchProfile, resolveProfile, PROFILES } from '../../src/background/llm/profiles';
import { buildSummaryPrompt } from '../../src/background/llm/prompts';
import { parseSummarySections } from '../../src/background/llm/parse';
import type { Article, StoryCluster } from '../../src/shared/contracts';

function cluster(titles: readonly string[], over: Partial<Article> = {}): StoryCluster {
  const articles = titles.map((title, i): Article => ({
    id: `a${i}`,
    title,
    url: `https://news.example.com/story/${i}`,
    sourceId: 'bbc',
    sourceName: 'BBC',
    publishedAt: '2026-06-03T12:00:00.000Z',
    ...over,
  }));
  return { id: 'c', headline: titles[0] ?? '', articles, newestAt: '2026-06-03T12:00:00.000Z' };
}

describe('matchProfile', () => {
  it('should match finance-news when titles carry two or more finance terms', () => {
    expect(matchProfile(cluster(['Sensex falls 800 points as inflation fears grip investors']))).toBe('finance-news');
  });

  it('should not match finance on a single incidental term', () => {
    expect(matchProfile(cluster(['Fans flood the Christmas market in Berlin']))).toBe('general');
  });

  it('should match tech-blog when every article is from Hacker News or a blog URL', () => {
    const c = cluster(['How we cut Postgres latency by 40%'], { sourceId: 'hackernews', sourceName: 'Hacker News' });
    expect(matchProfile(c)).toBe('tech-blog');
    const blog = cluster(['Scaling our queue'], { url: 'https://engineering.acme.com/queue' });
    expect(matchProfile(blog)).toBe('tech-blog');
  });

  it('should match tech-news from a tech source or two tech terms', () => {
    expect(matchProfile(cluster(['Startup raises seed round'], { sourceId: 'techcrunch' }))).toBe('tech-news');
    expect(matchProfile(cluster(['OpenAI ships a new chatbot for Android']))).toBe('tech-news');
  });

  it('should match whole words only (no "ai" inside "said")', () => {
    expect(matchProfile(cluster(['Minister said the rain will stay', 'Officials said roads closed']))).toBe('general');
  });

  it('should never auto-match ai-creator', () => {
    expect(matchProfile(cluster(['OpenAI releases new AI model for developers']))).not.toBe('ai-creator');
  });
});

describe('resolveProfile', () => {
  it('should let an explicit preference override matching', () => {
    const c = cluster(['Sensex falls as inflation fears grip investors']);
    expect(resolveProfile(c, 'auto').id).toBe('finance-news');
    expect(resolveProfile(c, 'ai-creator').id).toBe('ai-creator');
  });
});

describe('profile prompts', () => {
  it('should include the profile rubric and enrichment guidance', () => {
    const c = cluster(['Sensex falls as inflation fears grip investors']);
    const { system, user } = buildSummaryPrompt(c, 'short', { profile: PROFILES['finance-news'] });
    expect(system).toContain(PROFILES['finance-news'].analysis);
    expect(system).toContain('"importance"');
    expect(user).toContain('Never give investment advice');
  });

  it('should default to the general rubric with no extra enrichment', () => {
    const { system, user } = buildSummaryPrompt(cluster(['Storm hits coast']), 'short');
    expect(system).toContain(PROFILES.general.analysis);
    expect(user).not.toContain('Profile:');
  });
});

describe('importance parsing', () => {
  const base = { whatHappened: 'x', keyEvents: [], importantQuotes: [], whatHappensNext: '' };

  it('should keep a numeric or numeric-string score, rounded', () => {
    expect(parseSummarySections(JSON.stringify({ ...base, importance: 7.6, importanceReason: 'Big' })))
      .toMatchObject({ importance: 8, importanceReason: 'Big' });
    expect(parseSummarySections(JSON.stringify({ ...base, importance: '6' })).importance).toBe(6);
  });

  it('should drop an out-of-range or garbage score without failing the summary', () => {
    const out = parseSummarySections(JSON.stringify({ ...base, importance: 42 }));
    expect(out.importance).toBeUndefined();
    expect(out.whatHappened).toBe('x');
    expect(parseSummarySections(JSON.stringify({ ...base, importance: 'high' })).importance).toBeUndefined();
  });
});
