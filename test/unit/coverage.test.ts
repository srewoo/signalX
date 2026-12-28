import { describe, expect, it } from 'vitest';
import { outletCount, outletSummary, outletUnit } from '../../src/shared/coverage';
import type { StoryCluster } from '../../src/shared/contracts';

const cluster = (...names: string[]): StoryCluster => ({
  id: 'c',
  headline: 'Headline',
  newestAt: '2026-06-03T12:00:00.000Z',
  articles: names.map((sourceName, i) => ({
    id: String(i),
    title: 'Title',
    url: `https://example.com/${i}`,
    sourceId: 'gnews',
    sourceName,
    publishedAt: '2026-06-03T12:00:00.000Z',
  })),
});

describe('outletCount', () => {
  it('should count an outlet once when it published several articles', () => {
    expect(outletCount(cluster('BBC News', ' bbc news ', 'CNN'))).toBe(2);
  });

  it('should return 0 when the cluster has no articles', () => {
    expect(outletCount(cluster())).toBe(0);
  });
});

describe('outletSummary', () => {
  it('should list every outlet when they fit', () => {
    expect(outletSummary(cluster('BBC News', 'CNN'))).toBe('BBC News, CNN');
  });

  it('should count only distinct outlets in the remainder', () => {
    expect(outletSummary(cluster('BBC News', 'CNN', 'CNN', 'NPR', 'DW'))).toBe('BBC News, CNN +2');
  });

  it('should return an empty string when there are no articles', () => {
    expect(outletSummary(cluster())).toBe('');
  });
});

describe('outletUnit', () => {
  it('should be singular only for one', () => {
    expect([0, 1, 2].map(outletUnit)).toEqual(['outlets', 'outlet', 'outlets']);
  });
});
