import type { Article, StoryCluster } from '../../shared/contracts';
import { outletCount } from '../../shared/coverage';
import { stableHash } from '../hash';
import { buildModel, isSameStory, type SimilarityModel } from './similarity';

/**
 * Group articles covering the same story, without AI. Pure and deterministic so
 * it is unit-testable. similarity.ts decides whether two articles match; this
 * file decides which groups those matches form.
 */

const WINDOW_MS = 48 * 60 * 60 * 1000;
/**
 * Two groups only join when their articles are alike on average. One matching
 * pair is not enough: a digest headline ("Strike on Cuba. And, chip firm
 * charged") matches two unrelated stories and would glue them together.
 */
const MIN_GROUP_SIMILARITY = 0.14;
/**
 * Below this, two articles have nothing in common. A roundup headline ("Morning
 * brief: A, B") matches both its stories, so a group is only joined when most of
 * its articles relate to the newcomers, not just the roundup.
 */
const UNRELATED = 0.02;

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

interface Edge {
  readonly i: number;
  readonly j: number;
  readonly similarity: number;
}

/** Every matching pair, strongest first; ties resolve by position. */
function findEdges(members: readonly TimedArticle[], model: SimilarityModel): readonly Edge[] {
  const edges: Edge[] = [];
  for (let i = 0; i < members.length; i++) {
    for (let j = i + 1; j < members.length; j++) {
      const a = members[i];
      const b = members[j];
      const fa = model.features[i];
      const fb = model.features[j];
      if (!a || !b || !fa || !fb) continue;
      // Members are newest first, so everything after this is older still.
      if (a.ts - b.ts > WINDOW_MS) break;
      const similarity = model.similarity(fa, fb);
      if (isSameStory(similarity, model.shared(fa, fb))) edges.push({ i, j, similarity });
    }
  }
  return edges.sort((x, y) => y.similarity - x.similarity || x.i - y.i || x.j - y.j);
}

/**
 * The headline closest to all the others, so a story is not named after its
 * oddest article. Ties go to the newest (members arrive newest first).
 */
function centralHeadline(group: readonly number[], members: readonly TimedArticle[], alike: (i: number, j: number) => number): string {
  let best = -1;
  let headline = '';
  for (const i of [...group].sort((x, y) => x - y)) {
    const score = group.reduce((sum, j) => (i === j ? sum : sum + alike(i, j)), 0);
    if (score > best + 1e-9) {
      best = score;
      headline = members[i]?.article.title ?? '';
    }
  }
  return headline;
}

/**
 * Cluster articles by headline and snippet. Joins the strongest matches first,
 * then grows groups while they stay alike on average. Newest cluster first.
 */
export function clusterArticles(articles: readonly Article[]): readonly StoryCluster[] {
  const members: TimedArticle[] = articles
    .map((article) => ({ article, ts: Date.parse(article.publishedAt) || 0 }))
    .sort((x, y) => y.ts - x.ts || (x.article.id < y.article.id ? -1 : 1));
  const model = buildModel(members.map((m) => m.article), tokenize);
  const alike = (i: number, j: number): number => {
    const a = model.features[i];
    const b = model.features[j];
    return a && b ? model.similarity(a, b) : 0;
  };

  const groupOf = members.map((_, i): number[] => [i]);
  for (const { i, j } of findEdges(members, model)) {
    const a = groupOf[i];
    const b = groupOf[j];
    if (!a || !b || a === b) continue;
    let total = 0;
    let unrelated = 0;
    for (const x of a) {
      for (const y of b) {
        const score = alike(x, y);
        total += score;
        if (score < UNRELATED) unrelated += 1;
      }
    }
    const pairs = a.length * b.length;
    if (total / pairs < MIN_GROUP_SIMILARITY || unrelated * 2 >= pairs) continue;
    a.push(...b);
    for (const y of b) groupOf[y] = a;
  }

  const groups = [...new Set(groupOf)];
  return groupsToClusters(
    groups.map((g) => g.flatMap((i) => members[i] ?? [])),
    (_, index) => centralHeadline(groups[index] ?? [], members, alike),
  );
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

/**
 * Assemble grouped members into StoryClusters, newest cluster first. The newest
 * article names the story unless `pickHeadline` says otherwise.
 */
export function groupsToClusters(
  groups: readonly (readonly TimedArticle[])[],
  pickHeadline?: (group: readonly TimedArticle[], index: number) => string,
): readonly StoryCluster[] {
  return groups
    .map((group, index) => {
      const sorted = [...group].sort((x, y) => y.ts - x.ts);
      const arts = sorted.map((g) => g.article);
      const head = sorted[0];
      return {
        id: clusterId(arts),
        headline: pickHeadline?.(group, index) || head?.article.title || 'Untitled',
        articles: arts,
        newestAt: head ? head.article.publishedAt : new Date(0).toISOString(),
      } satisfies StoryCluster;
    })
    .sort((x, y) => Date.parse(y.newestAt) - Date.parse(x.newestAt));
}
