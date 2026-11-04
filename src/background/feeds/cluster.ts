import type { Article, StoryCluster } from '../../shared/contracts';
import { stableHash } from '../hash';

/**
 * Group articles covering the same story. Pure and deterministic so it is
 * unit-testable. Similarity = normalized-token Jaccard >= THRESHOLD, only
 * between articles within WINDOW_MS of each other.
 */

const THRESHOLD = 0.45;
const WINDOW_MS = 48 * 60 * 60 * 1000;

const STOPWORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'of', 'to', 'in', 'on', 'for', 'with',
  'at', 'by', 'from', 'as', 'is', 'are', 'was', 'were', 'be', 'been', 'has',
  'have', 'had', 'will', 'would', 'says', 'said', 'after', 'over', 'new', 'amid',
]);

// Ideographic scripts (CJK, Hiragana, Katakana, Hangul) where a 1–2 char token
// is a meaningful word — the ASCII `length > 2` floor would wrongly drop them.
const CJK_RE = /[぀-ヿ㐀-鿿가-힯豈-﫿]/u;

/** Keep tokens that carry signal: length > 2, OR any ideographic content. */
export function keepToken(t: string): boolean {
  if (STOPWORDS.has(t)) return false;
  return [...t].length > 2 || CJK_RE.test(t);
}

export function tokenize(title: string): ReadonlySet<string> {
  // NFKC + Unicode-aware class so Devanagari/Tamil/Arabic/CJK titles survive;
  // the old ASCII-only strip collapsed every non-Latin title to an empty set,
  // making each its own singleton cluster (no cross-source dedup).
  // \p{M} (combining marks) is required so Indic vowel signs/matras stay
  // attached to their base letter instead of shattering the word.
  const tokens = title
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}\s]/gu, ' ')
    .split(/\s+/)
    .filter(keepToken);
  return new Set(tokens);
}

function jaccard(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const t of a) if (b.has(t)) inter++;
  const union = a.size + b.size - inter;
  return union === 0 ? 0 : inter / union;
}

interface Member {
  readonly article: Article;
  readonly tokens: ReadonlySet<string>;
  readonly ts: number;
}

/** Minimal member shape shared with the semantic (vector) clusterer. */
export interface TimedArticle {
  readonly article: Article;
  readonly ts: number;
}

function clusterId(articles: readonly Article[]): string {
  // Deterministic id from the sorted set of article ids in the cluster.
  const key = [...articles.map((a) => a.id)].sort().join('|');
  return `c_${stableHash(key)}`;
}

/** Single linkage: a candidate belongs to a group if it matches ANY member. */
function matchesGroup(group: readonly Member[], m: Member): boolean {
  for (const member of group) {
    if (Math.abs(member.ts - m.ts) > WINDOW_MS) continue;
    if (jaccard(member.tokens, m.tokens) >= THRESHOLD) return true;
  }
  return false;
}

/**
 * Cluster articles by title similarity. Stable ordering: newest cluster first.
 * Single-linkage agglomerative: a candidate joins a group when it matches ANY
 * existing member (not just the first — the old head-only check fragmented
 * transitive stories: C matching B but not A never joined A's group). When a
 * candidate bridges several groups, those groups merge.
 */
export function clusterArticles(articles: readonly Article[]): readonly StoryCluster[] {
  const members: Member[] = articles
    .map((article) => ({
      article,
      tokens: tokenize(article.title),
      ts: Date.parse(article.publishedAt) || 0,
    }))
    .sort((x, y) => y.ts - x.ts);

  const groups: Member[][] = [];
  for (const m of members) {
    const hits: number[] = [];
    for (let gi = 0; gi < groups.length; gi++) {
      const group = groups[gi];
      if (group && matchesGroup(group, m)) hits.push(gi);
    }
    const first = hits.length > 0 ? groups[hits[0] ?? -1] : undefined;
    if (!first) {
      groups.push([m]);
      continue;
    }
    first.push(m);
    // The candidate bridges multiple groups — merge them all into the first.
    for (let i = hits.length - 1; i >= 1; i--) {
      const gi = hits[i];
      if (gi === undefined) continue;
      const merged = groups[gi];
      if (merged) first.push(...merged);
      groups.splice(gi, 1);
    }
  }

  return groupsToClusters(groups);
}

/**
 * Stable partition: clusters matching `pin` are moved ahead of the rest while
 * each partition keeps its incoming order. Applied to already-sorted
 * (newest-first) clusters, so pinned clusters lead — newest-first among
 * themselves — followed by the remaining clusters, still newest-first.
 */
export function pinClusters(
  clusters: readonly StoryCluster[],
  pin: (cluster: StoryCluster) => boolean,
): readonly StoryCluster[] {
  const pinned: StoryCluster[] = [];
  const rest: StoryCluster[] = [];
  for (const c of clusters) (pin(c) ? pinned : rest).push(c);
  return [...pinned, ...rest];
}

/**
 * Distinct outlets covering a cluster. Keyed on sourceName, not sourceId:
 * Google News items share one sourceId but carry the real publisher name.
 */
export function outletCount(cluster: StoryCluster): number {
  return new Set(cluster.articles.map((a) => a.sourceName.trim().toLowerCase())).size;
}

const GRAVITY = 1.5;
const AGE_OFFSET_H = 2;

/**
 * Importance order: outlet coverage decayed by age (HN-style gravity), so a
 * story 10 outlets picked up 3h ago beats a single-source item from 1 min ago,
 * while day-old stories still sink. Stable sort: ties keep incoming
 * (newest-first) order. Undateable clusters are treated as maximally old.
 */
export function rankClusters(
  clusters: readonly StoryCluster[],
  now: number = Date.now(),
): readonly StoryCluster[] {
  const score = (c: StoryCluster): number => {
    const ts = Date.parse(c.newestAt);
    if (Number.isNaN(ts)) return 0;
    const ageH = Math.max(0, now - ts) / 3_600_000;
    return outletCount(c) / Math.pow(ageH + AGE_OFFSET_H, GRAVITY);
  };
  return clusters
    .map((c) => ({ c, s: score(c) }))
    .sort((x, y) => y.s - x.s)
    .map((x) => x.c);
}

/** Assemble grouped members into StoryClusters (newest member leads, newest cluster first). */
export function groupsToClusters(groups: readonly (readonly TimedArticle[])[]): readonly StoryCluster[] {
  return groups
    .map((group) => {
      const sorted = [...group].sort((x, y) => y.ts - x.ts);
      const arts = sorted.map((g) => g.article);
      const head = sorted[0];
      return {
        id: clusterId(arts),
        headline: head ? head.article.title : 'Untitled',
        articles: arts,
        newestAt: head ? head.article.publishedAt : new Date(0).toISOString(),
      } satisfies StoryCluster;
    })
    .sort((x, y) => Date.parse(y.newestAt) - Date.parse(x.newestAt));
}
