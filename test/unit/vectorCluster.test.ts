import { describe, it, expect } from 'vitest';
import {
  clusterArticlesByVectors,
  cosineSim,
} from '../../src/background/feeds/vectorCluster';
import type { Article } from '../../src/shared/contracts';

function art(id: string, title: string, hoursAgo: number): Article {
  return {
    id,
    title,
    url: `https://example.com/${id}`,
    sourceId: 's',
    sourceName: 'S',
    publishedAt: new Date(Date.UTC(2026, 5, 10, 12 - hoursAgo)).toISOString(),
  };
}

describe('cosineSim', () => {
  it('should be 1 for identical vectors and 0 for orthogonal vectors', () => {
    expect(cosineSim([1, 0], [1, 0])).toBeCloseTo(1);
    expect(cosineSim([1, 0], [0, 1])).toBeCloseTo(0);
  });

  it('should return 0 for empty or mismatched-length vectors', () => {
    expect(cosineSim([], [])).toBe(0);
    expect(cosineSim([1], [1, 2])).toBe(0);
  });
});

describe('clusterArticlesByVectors', () => {
  // Synthetic vectors: same story = nearly parallel, different = orthogonal.
  // This is what embeddings buy us: zero token overlap, same cluster.
  const STORY_A1 = [1, 0.05, 0];
  const STORY_A2 = [0.98, 0.06, 0.01]; // "same story, different language"
  const STORY_B = [0, 1, 0.05];

  it('should cluster cosine-similar titles even with zero shared tokens', () => {
    const a1 = art('a1', 'Election results announced in Delhi', 0);
    const a2 = art('a2', 'दिल्ली में चुनाव परिणाम घोषित', 1); // Hindi, no token overlap
    const b = art('b', 'Champions League final tonight', 2);
    const clusters = clusterArticlesByVectors([a1, a2, b], [STORY_A1, STORY_A2, STORY_B]);
    expect(clusters).toHaveLength(2);
    const big = clusters.find((c) => c.articles.length === 2);
    expect(big?.articles.map((x) => x.id).sort()).toEqual(['a1', 'a2']);
  });

  it('should make articles with missing vectors singletons, never merged', () => {
    const a = art('a', 'one', 0);
    const b = art('b', 'two', 1);
    const clusters = clusterArticlesByVectors([a, b], [STORY_A1, []]);
    expect(clusters).toHaveLength(2);
  });

  it('should respect the 48h window even for similar vectors', () => {
    const recent = art('r', 'story now', 0);
    const old = art('o', 'story then', 80); // > 48h apart
    const clusters = clusterArticlesByVectors([recent, old], [STORY_A1, STORY_A2]);
    expect(clusters).toHaveLength(2);
  });

  it('should be deterministic across runs', () => {
    const arts = [art('1', 'x', 0), art('2', 'y', 1), art('3', 'z', 2)];
    const vecs = [STORY_A1, STORY_A2, STORY_B];
    expect(clusterArticlesByVectors(arts, vecs).map((c) => c.id)).toEqual(
      clusterArticlesByVectors(arts, vecs).map((c) => c.id),
    );
  });
});
