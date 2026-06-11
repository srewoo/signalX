import type { Article, StoryCluster } from '../../shared/contracts';
import { groupsToClusters } from './cluster';

/**
 * Semantic clustering over title embeddings. Pure and deterministic — vectors
 * arrive from the caller (llm/embeddings + session cache), so this stays
 * unit-testable with synthetic vectors. Same single-linkage + merge semantics
 * and 48h window as the lexical clusterer; only the similarity metric differs.
 * Cosine catches paraphrases and cross-language coverage that token overlap
 * cannot.
 */

/** Same-story title pairs typically land well above this; unrelated well below. */
export const COSINE_THRESHOLD = 0.78;
const WINDOW_MS = 48 * 60 * 60 * 1000;

export function cosineSim(a: readonly number[], b: readonly number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    dot += x * y;
    na += x * x;
    nb += y * y;
  }
  if (na === 0 || nb === 0) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

interface VMember {
  readonly article: Article;
  readonly vector: readonly number[];
  readonly ts: number;
}

function matchesGroup(group: readonly VMember[], m: VMember, threshold: number): boolean {
  for (const member of group) {
    if (Math.abs(member.ts - m.ts) > WINDOW_MS) continue;
    if (cosineSim(member.vector, m.vector) >= threshold) return true;
  }
  return false;
}

/**
 * Cluster articles whose title vectors are cosine-similar. `vectors[i]`
 * corresponds to `articles[i]`; an article with a missing/empty vector becomes
 * its own singleton (never silently merged).
 */
export function clusterArticlesByVectors(
  articles: readonly Article[],
  vectors: readonly (readonly number[])[],
  threshold = COSINE_THRESHOLD,
): readonly StoryCluster[] {
  const members: VMember[] = articles
    .map((article, i) => ({
      article,
      vector: vectors[i] ?? [],
      ts: Date.parse(article.publishedAt) || 0,
    }))
    .sort((x, y) => y.ts - x.ts);

  const groups: VMember[][] = [];
  for (const m of members) {
    if (m.vector.length === 0) {
      groups.push([m]);
      continue;
    }
    const hits: number[] = [];
    for (let gi = 0; gi < groups.length; gi++) {
      const group = groups[gi];
      if (group && matchesGroup(group, m, threshold)) hits.push(gi);
    }
    const first = hits.length > 0 ? groups[hits[0] ?? -1] : undefined;
    if (!first) {
      groups.push([m]);
      continue;
    }
    first.push(m);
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
