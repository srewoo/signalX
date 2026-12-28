import type { Article } from '../../shared/contracts';

/**
 * Same-story similarity for keyless clustering. Every outlet words its headline
 * differently, so raw word overlap misses most shared stories. Words are
 * stemmed, then weighted by how rare they are across the current batch: two
 * headlines sharing "Motsepe" are related, two sharing "president" are not.
 * Pure and deterministic.
 */

/** Weight of a word that only appears in the snippet, relative to the title. */
const SNIPPET_WEIGHT = 0.4;
const SNIPPET_CHARS = 200;
/** A word in more than this share of the batch cannot count as evidence. */
const COMMON_SHARE = 0.04;
/** Small batches say nothing about rarity, so any word may count there. */
const COMMON_FLOOR = 3;

/** Headline furniture: carries no story identity even when it is rare. */
const FURNITURE = new Set([
  'live', 'update', 'know', 'far', 'what', 'why', 'how', 'who', 'when', 'where', 'this', 'that',
  'its', 'his', 'her', 'their', 'they', 'she', 'you', 'your', 'our', 'not', 'can', 'could', 'may',
  'more', 'than', 'about', 'into', 'out', 'off', 'all', 'day', 'week', 'year', 'month', 'today',
  'first', 'last', 'next', 'top', 'news', 'story', 'report', 'video', 'watch', 'photo', 'here', 'say',
  'tell', 'make', 'get', 'take', 'back', 'one', 'two', 'three', 'people', 'time', 'against',
  'before', 'during', 'under', 'between', 'while', 'amid', 'despite', 'just', 'still', 'also',
]);

/** Light suffix stripping, enough to match strikes/strike and attacked/attack. */
export function stem(word: string): string {
  if (!/^[a-z]+$/.test(word) || word.length < 5) return word;
  if (word.endsWith('ies')) return `${word.slice(0, -3)}y`;
  const base = word
    .replace(/(?:ing|ed)$/, (m) => (word.length - m.length >= 4 ? '' : m))
    .replace(/(?:ss|us|is)$|s$/, (m) => (m === 's' ? '' : m));
  // "strike", "strikes" and "striking" must land on the same stem.
  return base.length > 4 ? base.replace(/e$/, '') : base;
}

type Tokenizer = (text: string) => ReadonlySet<string>;

export interface Features {
  /** Stem → weight, normalised to unit length. */
  readonly vector: ReadonlyMap<string, number>;
  readonly titleStems: ReadonlySet<string>;
}

const stems = (tokens: ReadonlySet<string>): Set<string> => {
  const out = new Set<string>();
  for (const t of tokens) {
    const s = stem(t);
    if (!FURNITURE.has(s) && !FURNITURE.has(t)) out.add(s);
  }
  return out;
};

export interface SimilarityModel {
  readonly features: readonly Features[];
  /** Cosine similarity, 0–1. */
  readonly similarity: (a: Features, b: Features) => number;
  /** Words both titles contain, and how many of those are distinctive. */
  readonly shared: (a: Features, b: Features) => SharedWords;
}

export interface SharedWords {
  readonly all: number;
  readonly rare: number;
}

/**
 * Is this pair the same story? The more distinctive words two titles share, the
 * less overall similarity is needed. Thresholds were tuned on live US and
 * German top feeds and checked on India, UK and Australia (December 2026).
 */
export function isSameStory(similarity: number, shared: SharedWords): boolean {
  if (shared.rare >= 3) return similarity >= 0.2;
  if (shared.rare === 2) return similarity >= 0.24;
  return shared.all >= 2 && similarity >= 0.3;
}

function normalise(weights: Map<string, number>): ReadonlyMap<string, number> {
  let sum = 0;
  for (const w of weights.values()) sum += w * w;
  const len = Math.sqrt(sum) || 1;
  for (const [k, w] of weights) weights.set(k, w / len);
  return weights;
}

export function buildModel(articles: readonly Article[], tokenize: Tokenizer): SimilarityModel {
  const parts = articles.map((a) => {
    const title = stems(tokenize(a.title));
    const snippet = stems(tokenize((a.snippet ?? '').slice(0, SNIPPET_CHARS)));
    return { title, snippet };
  });

  const df = new Map<string, number>();
  for (const { title, snippet } of parts) {
    for (const s of new Set([...title, ...snippet])) df.set(s, (df.get(s) ?? 0) + 1);
  }
  const n = articles.length;
  const idf = (s: string): number => Math.log(1 + n / (df.get(s) ?? 1));
  const commonAt = Math.max(COMMON_FLOOR, n * COMMON_SHARE);

  const features = parts.map(({ title, snippet }): Features => {
    const weights = new Map<string, number>();
    for (const s of snippet) weights.set(s, idf(s) * SNIPPET_WEIGHT);
    for (const s of title) weights.set(s, idf(s));
    return { vector: normalise(weights), titleStems: title };
  });

  return {
    features,
    similarity: (a, b) => {
      const [small, large] = a.vector.size <= b.vector.size ? [a.vector, b.vector] : [b.vector, a.vector];
      let dot = 0;
      for (const [k, w] of small) dot += w * (large.get(k) ?? 0);
      return dot;
    },
    shared: (a, b) => {
      let all = 0;
      let rare = 0;
      for (const s of a.titleStems) {
        if (!b.titleStems.has(s)) continue;
        all += 1;
        if ((df.get(s) ?? 0) <= commonAt) rare += 1;
      }
      return { all, rare };
    },
  };
}
