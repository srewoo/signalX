import { describe, it, expect } from 'vitest';
import { clusterArticles, outletCount, pinClusters, rankClusters, tokenize } from '../../src/background/feeds/cluster';
import type { Article, StoryCluster } from '../../src/shared/contracts';

const BASE = '2026-06-03T12:00:00.000Z';

function article(over: Partial<Article> & { id: string; title: string }): Article {
  return {
    url: `https://example.com/${over.id}`,
    sourceId: 'src',
    sourceName: 'Source',
    publishedAt: BASE,
    ...over,
  };
}

describe('tokenize', () => {
  it('should lowercase, strip punctuation and drop stopwords/short tokens when given a title', () => {
    const t = tokenize('The RBI Says: New POLICY!!');
    expect(t.has('rbi')).toBe(true);
    expect(t.has('policy')).toBe(true);
    // 'the', 'says', 'new' are stopwords; nothing <=2 chars
    expect(t.has('the')).toBe(false);
    expect(t.has('says')).toBe(false);
    expect(t.has('new')).toBe(false);
  });

  it('should return an empty set when given an all-stopword title', () => {
    expect(tokenize('the and or but').size).toBe(0);
  });

  it('should keep unicode-adjacent ascii tokens when given a unicode title', () => {
    const t = tokenize('Café opens München bureau');
    // non-ascii chars replaced by spaces; surrounding ascii fragments survive
    expect(t.has('opens')).toBe(true);
    expect(t.has('bureau')).toBe(true);
  });
});

describe('clusterArticles', () => {
  it('should return an empty array when given empty input', () => {
    expect(clusterArticles([])).toEqual([]);
  });

  it('should return a single cluster when given a single article', () => {
    const out = clusterArticles([article({ id: '1', title: 'Mars rover finds water ice deposits' })]);
    expect(out).toHaveLength(1);
    expect(out[0]!.articles).toHaveLength(1);
    expect(out[0]!.headline).toBe('Mars rover finds water ice deposits');
  });

  it('should group articles with identical titles when clustering', () => {
    const out = clusterArticles([
      article({ id: '1', title: 'Mars rover finds water ice deposits' }),
      article({ id: '2', title: 'Mars rover finds water ice deposits' }),
    ]);
    expect(out).toHaveLength(1);
    expect(out[0]!.articles).toHaveLength(2);
  });

  it('should keep dissimilar titles in separate clusters when clustering', () => {
    const out = clusterArticles([
      article({ id: '1', title: 'Mars rover finds water ice deposits' }),
      article({ id: '2', title: 'Stock markets rally on rate cut hopes' }),
    ]);
    expect(out).toHaveLength(2);
  });

  it('should cluster titles at or above the Jaccard threshold and split below it', () => {
    // tokens A: {election, results, declared, today}  B shares 'election','results'
    // A∩B over A∪B controls the threshold (0.45).
    const high = clusterArticles([
      article({ id: '1', title: 'Election results announced winner today' }),
      article({ id: '2', title: 'Election results announced winner tonight' }),
    ]);
    expect(high).toHaveLength(1); // 4/5 = 0.8 >= 0.45

    const low = clusterArticles([
      article({ id: '1', title: 'Election results announced winner today' }),
      article({ id: '2', title: 'Cricket match cancelled winner today' }),
    ]);
    // shared meaningful tokens: 'winner','today' (2) vs union ~6 => ~0.33 < 0.45
    expect(low).toHaveLength(2);
  });

  it('should NOT cluster similar titles when they fall outside the 48h window', () => {
    const out = clusterArticles([
      article({ id: '1', title: 'Floods devastate coastal towns region', publishedAt: '2026-06-03T12:00:00.000Z' }),
      article({ id: '2', title: 'Floods devastate coastal towns region', publishedAt: '2026-05-30T12:00:00.000Z' }),
    ]);
    expect(out).toHaveLength(2);
  });

  it('should cluster similar titles when within the 48h window', () => {
    const out = clusterArticles([
      article({ id: '1', title: 'Floods devastate coastal towns region', publishedAt: '2026-06-03T12:00:00.000Z' }),
      article({ id: '2', title: 'Floods devastate coastal towns region', publishedAt: '2026-06-02T12:00:00.000Z' }),
    ]);
    expect(out).toHaveLength(1);
  });

  it('should produce deterministic cluster ids and ordering when run repeatedly', () => {
    const input = [
      article({ id: 'a', title: 'Budget tabled in parliament debate', publishedAt: '2026-06-03T10:00:00.000Z' }),
      article({ id: 'b', title: 'Budget tabled in parliament debate', publishedAt: '2026-06-03T11:00:00.000Z' }),
      article({ id: 'c', title: 'Tennis champion retires from sport', publishedAt: '2026-06-03T09:00:00.000Z' }),
    ];
    const a = clusterArticles(input);
    const b = clusterArticles([...input].reverse());
    expect(a.map((c) => c.id)).toEqual(b.map((c) => c.id));
  });

  it('should order clusters newest-first when clustering', () => {
    const out = clusterArticles([
      article({ id: 'old', title: 'Old singular story alpha', publishedAt: '2026-06-01T00:00:00.000Z' }),
      article({ id: 'new', title: 'New singular story beta', publishedAt: '2026-06-03T00:00:00.000Z' }),
    ]);
    expect(out[0]!.headline).toContain('beta');
    expect(out[0]!.newestAt > out[1]!.newestAt).toBe(true);
  });

  it('should pick the newest article title as headline when clustering', () => {
    const out = clusterArticles([
      article({ id: '1', title: 'Quake hits city early reports emerge', publishedAt: '2026-06-03T08:00:00.000Z' }),
      article({ id: '2', title: 'Quake hits city reports emerge update', publishedAt: '2026-06-03T12:00:00.000Z' }),
    ]);
    expect(out).toHaveLength(1);
    expect(out[0]!.headline).toContain('update');
  });

  it('should handle unicode titles without throwing when clustering', () => {
    const out = clusterArticles([
      article({ id: '1', title: '東京 markets surge 日本 economy' }),
      article({ id: '2', title: '東京 markets surge 日本 economy' }),
    ]);
    expect(out).toHaveLength(1);
  });

  it('should treat invalid publishedAt as ts 0 without throwing when clustering', () => {
    const out = clusterArticles([
      article({ id: '1', title: 'Some unique headline here today', publishedAt: 'not-a-date' }),
    ]);
    expect(out).toHaveLength(1);
  });

  it('should retain Devanagari tokens (not collapse to an empty set)', () => {
    // The old ASCII-only strip wiped these; tokenization must keep them so
    // non-Latin stories can cluster.
    const t = tokenize('महाराष्ट्र विधान परिषद चुनाव');
    expect(t.size).toBeGreaterThan(0);
    expect(t.has('चुनाव')).toBe(true);
  });

  it('should keep ideographic 1-2 char tokens (CJK words)', () => {
    const t = tokenize('東京 経済');
    expect(t.has('東京')).toBe(true);
    expect(t.has('経済')).toBe(true);
  });

  it('should cluster two sources covering the same Devanagari story', () => {
    const out = clusterArticles([
      article({ id: '1', title: 'महाराष्ट्र विधान परिषद चुनाव परिणाम घोषित', sourceId: 'a' }),
      article({ id: '2', title: 'महाराष्ट्र विधान परिषद चुनाव परिणाम आज', sourceId: 'b' }),
    ]);
    expect(out).toHaveLength(1);
    expect(out[0]!.articles).toHaveLength(2);
  });
});

import { clusterArticles as clusterAgglomerative } from '../../src/background/feeds/cluster';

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

describe('clusterArticles single-linkage', () => {
  it('should cluster a transitive chain A~B~C even when A and C are dissimilar', () => {
    // Jaccard(a,b) = 4/8 = 0.5, Jaccard(b,c) = 4/7 = 0.57, Jaccard(a,c) = 2/9 = 0.22.
    // Head-only matching left c out (c vs a < threshold); single linkage joins via b.
    const a = art('a', 'solar energy investment plan announced delhi', 0);
    const b = art('b', 'solar energy investment plan cabinet nod', 1);
    const c = art('c', 'cabinet nod investment plan welcomed', 2);
    const clusters = clusterAgglomerative([a, b, c]);
    expect(clusters).toHaveLength(1);
    expect(clusters[0]?.articles).toHaveLength(3);
  });

  it('should merge two existing groups when a later article bridges them', () => {
    // x, y dissimilar (Jaccard 0). bridge is OLDEST so it is processed last,
    // after x and y are already separate groups: Jaccard(bridge,x) =
    // Jaccard(bridge,y) = 3/6 = 0.5 - it must merge both groups into one.
    const x = art('x', 'Apple Vision headset', 0);
    const y = art('y', 'Samsung Galaxy foldable', 1);
    const bridge = art('z', 'Apple Vision headset Samsung Galaxy foldable', 5);
    const clusters = clusterAgglomerative([x, y, bridge]);
    const sizes = clusters.map((c) => c.articles.length).sort();
    expect(sizes).toEqual([3]);
  });

  it('should keep dissimilar articles in separate clusters', () => {
    const a = art('p', 'cricket world cup final reaches thrilling climax mumbai', 0);
    const b = art('q', 'central bank raises interest rates quarter point', 1);
    expect(clusterAgglomerative([a, b])).toHaveLength(2);
  });

  it('should be deterministic across repeated runs', () => {
    const arts = [
      art('1', 'storm batters coastal towns thousands evacuated', 0),
      art('2', 'coastal towns evacuated thousands storm damage', 5),
      art('3', 'parliament passes budget bill late night vote', 2),
      art('4', 'budget bill passes parliament after late vote', 6),
    ];
    const r1 = clusterAgglomerative(arts).map((c) => c.id);
    const r2 = clusterAgglomerative(arts).map((c) => c.id);
    expect(r1).toEqual(r2);
  });
});

describe('pinClusters', () => {
  function cluster(id: string, newestAt: string): StoryCluster {
    return { id, headline: id, articles: [], newestAt };
  }

  it('should move matching clusters ahead of the rest when given a predicate', () => {
    const a = cluster('a', '2026-06-03T12:00:00.000Z');
    const b = cluster('b', '2026-06-03T11:00:00.000Z');
    const c = cluster('c', '2026-06-03T10:00:00.000Z');
    const out = pinClusters([a, b, c], (x) => x.id === 'c');
    expect(out.map((x) => x.id)).toEqual(['c', 'a', 'b']);
  });

  it('should preserve incoming order within each partition when pinning', () => {
    // Already newest-first: pinned keep their newest-first order, so do the rest.
    const a = cluster('a', '2026-06-03T12:00:00.000Z'); // pinned
    const b = cluster('b', '2026-06-03T11:00:00.000Z'); // rest
    const c = cluster('c', '2026-06-03T10:00:00.000Z'); // pinned
    const out = pinClusters([a, b, c], (x) => x.id === 'a' || x.id === 'c');
    expect(out.map((x) => x.id)).toEqual(['a', 'c', 'b']);
  });

  it('should return the list unchanged when nothing matches', () => {
    const a = cluster('a', '2026-06-03T12:00:00.000Z');
    const b = cluster('b', '2026-06-03T11:00:00.000Z');
    const out = pinClusters([a, b], () => false);
    expect(out.map((x) => x.id)).toEqual(['a', 'b']);
  });

  it('should return the list unchanged when everything matches', () => {
    const a = cluster('a', '2026-06-03T12:00:00.000Z');
    const b = cluster('b', '2026-06-03T11:00:00.000Z');
    const out = pinClusters([a, b], () => true);
    expect(out.map((x) => x.id)).toEqual(['a', 'b']);
  });
});

describe('outletCount', () => {
  it('should count distinct publishers by name, ignoring case and shared sourceIds', () => {
    const c: StoryCluster = {
      id: 'c', headline: 'h', newestAt: BASE,
      articles: [
        article({ id: '1', title: 't', sourceId: 'gnews', sourceName: 'Reuters' }),
        article({ id: '2', title: 't', sourceId: 'gnews', sourceName: 'reuters ' }),
        article({ id: '3', title: 't', sourceId: 'gnews', sourceName: 'BBC' }),
      ],
    };
    expect(outletCount(c)).toBe(2);
  });
});

describe('rankClusters', () => {
  const NOW = Date.parse(BASE);
  const hoursAgo = (h: number): string => new Date(NOW - h * 3_600_000).toISOString();
  const cl = (id: string, outlets: number, at: string): StoryCluster => ({
    id, headline: id, newestAt: at,
    articles: Array.from({ length: outlets }, (_, i) =>
      article({ id: `${id}${i}`, title: id, sourceName: `Outlet ${i}`, publishedAt: at })),
  });

  it('should rank a widely covered story above a fresher single-source one', () => {
    const out = rankClusters([cl('solo', 1, hoursAgo(0)), cl('big', 10, hoursAgo(3))], NOW);
    expect(out.map((c) => c.id)).toEqual(['big', 'solo']);
  });

  it('should let a day-old story sink below a fresh small one', () => {
    const out = rankClusters([cl('old', 5, hoursAgo(24)), cl('fresh', 2, hoursAgo(0))], NOW);
    expect(out.map((c) => c.id)).toEqual(['fresh', 'old']);
  });

  it('should keep incoming order on ties and put undateable clusters last', () => {
    const out = rankClusters(
      [cl('bad', 9, 'not-a-date'), cl('a', 1, hoursAgo(1)), cl('b', 1, hoursAgo(1))],
      NOW,
    );
    expect(out.map((c) => c.id)).toEqual(['a', 'b', 'bad']);
  });
});
