import { describe, expect, it } from 'vitest';
import { clusterArticles } from '../../src/background/feeds/cluster';
import { stem } from '../../src/background/feeds/similarity';
import type { Article } from '../../src/shared/contracts';

const now = Date.now();
const item = (outlet: string, title: string, i: number): Article => ({
  id: `${outlet}-${i}`, title, url: `https://${outlet}.com/${i}`, sourceId: outlet, sourceName: outlet,
  publishedAt: new Date(now - i * 60_000).toISOString(),
});

// Rarity only means something in a feed-sized batch. Every filler word is unique.
const letters = (n: number): string => String.fromCharCode(97 + Math.floor(n / 26), 97 + (n % 26));
const OTHER = Array.from({ length: 150 }, (_, i) =>
  item(`other${i}`, ['qua', 'zor', 'vim', 'plo', 'gru'].map((w) => `${w}${letters(i)}x`).join(' '), i + 20));

const groupOf = (titles: readonly string[]): number => {
  const items = titles.map((t, i) => item(`outlet${i}`, t, i));
  const clusters = clusterArticles([...items, ...OTHER]);
  return Math.max(...clusters.map((c) => c.articles.filter((a) => a.sourceId.startsWith('outlet')).length));
};

describe('stem', () => {
  it('should land word forms on one stem', () => {
    expect(new Set(['strike', 'strikes', 'striking'].map(stem)).size).toBe(1);
  });
});

describe('keyless grouping', () => {
  it('should group one story that every outlet words differently', () => {
    expect(groupOf([
      'Motsepe re-elected as CAF chief',
      'Patrice Motsepe wins second term leading CAF',
      'CAF presidency: Motsepe secures re-election',
    ])).toBe(3);
  });

  it('should keep different stories about the same office apart', () => {
    expect(groupOf([
      'President signs farm subsidy bill into law',
      'President visits flood victims in coastal towns',
      'President names new ambassador to Japan',
    ])).toBe(1);
  });

  it('should not let a digest headline chain unrelated stories together', () => {
    const clusters = clusterArticles([
      item('a', 'Volcano erupts in Sicily as tourists flee', 1),
      item('b', 'Morning brief: volcano erupts in Sicily, senator resigns over loan', 2),
      item('c', 'Senator resigns over undisclosed loan', 3),
      ...OTHER,
    ]);
    const has = (id: string) => clusters.find((c) => c.articles.some((x) => x.sourceId === id));
    expect(has('a')).not.toBe(has('c'));
  });
});
