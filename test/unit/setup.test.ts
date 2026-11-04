import { describe, it, expect } from 'vitest';
import { clampPlan, keywordPlan } from '../../src/background/setup';
import { RECOMMENDED_FEEDS } from '../../src/shared/recommendedFeeds';

describe('clampPlan', () => {
  it('should drop unknown feed ids so the model can never introduce a URL', () => {
    const plan = clampPlan({ feedIds: ['openai', 'https://evil.example/rss', 'nope', 'openai'], followedTopics: [], summaryProfile: 'auto' }, true);
    expect(plan.feedIds).toEqual(['openai']);
  });

  it('should trim, de-duplicate case-insensitively, and cap topics', () => {
    const plan = clampPlan({ feedIds: [], followedTopics: [' AI ', 'ai', 'x', 'a', 'b1', 'c1', 'd1', 'e1', 'f1', 'g1'], summaryProfile: 'auto' }, true);
    expect(plan.followedTopics).toEqual(['AI', 'b1', 'c1', 'd1', 'e1', 'f1']);
  });
});

describe('keywordPlan', () => {
  it('should match catalogue tags and pick the finance profile for market interests', () => {
    const plan = keywordPlan('Indian stock markets, sensex, interest rates');
    expect(plan.usedAi).toBe(false);
    expect(plan.feedIds).toContain('et-markets');
    expect(plan.summaryProfile).toBe('finance-news');
    expect(plan.followedTopics).toEqual(['Indian stock markets', 'sensex', 'interest rates']);
  });

  it('should return no feeds when nothing matches', () => {
    expect(keywordPlan('gardening').feedIds).toEqual([]);
  });
});

describe('RECOMMENDED_FEEDS', () => {
  it('should have unique ids and https URLs only', () => {
    const ids = RECOMMENDED_FEEDS.map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const f of RECOMMENDED_FEEDS) expect(f.url.startsWith('https://'), f.id).toBe(true);
  });
});
