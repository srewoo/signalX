import type { Preferences, StoryCluster } from '../../shared/contracts';
import { groupsToClusters } from './cluster';

/** Remove muted outlets and topics from stories just before they reach the panel. */

type Mutes = Pick<Preferences, 'mutedOutlets' | 'mutedTopics'>;

const norm = (s: string): string => s.normalize('NFKC').trim().toLowerCase();

/** Whole words only: muting "art" must not hide "party". */
function mentions(text: string, phrase: string): boolean {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
  return new RegExp(`(?<![\\p{L}\\p{N}\\p{M}])${escaped}(?![\\p{L}\\p{N}\\p{M}])`, 'u').test(text);
}

/** About a topic: the headline says so, or at least half the articles do. */
function isAbout(cluster: StoryCluster, phrase: string): boolean {
  if (mentions(norm(cluster.headline), phrase)) return true;
  const hits = cluster.articles.filter((a) => mentions(norm(a.title), phrase)).length;
  return hits * 2 >= cluster.articles.length;
}

function withoutOutlets(cluster: StoryCluster, muted: ReadonlySet<string>): StoryCluster | null {
  const kept = cluster.articles.filter((a) => !muted.has(norm(a.sourceName)));
  if (kept.length === cluster.articles.length) return cluster;
  // A new id, because the old one may have a cached summary built from the muted outlet.
  const headline = kept.some((a) => a.title === cluster.headline) ? cluster.headline : undefined;
  const rebuilt = groupsToClusters(
    [kept.map((article) => ({ article, ts: Date.parse(article.publishedAt) || 0 }))],
    headline === undefined ? undefined : () => headline,
  )[0];
  return kept.length > 0 && rebuilt ? rebuilt : null;
}

export function applyMutes(clusters: readonly StoryCluster[], mutes: Mutes): readonly StoryCluster[] {
  const outlets = new Set(mutes.mutedOutlets.map(norm).filter(Boolean));
  const topics = mutes.mutedTopics.map(norm).filter(Boolean);
  if (outlets.size === 0 && topics.length === 0) return clusters;
  return clusters.flatMap((c) => {
    const kept = withoutOutlets(c, outlets);
    return kept && !topics.some((t) => isAbout(kept, t)) ? [kept] : [];
  });
}
