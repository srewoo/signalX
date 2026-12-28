/** Outlet coverage of a story cluster, shared by feed ranking and the panel. */

import type { StoryCluster } from './contracts';

/**
 * Distinct outlet names in cluster order (newest article first). Keyed on
 * sourceName, not sourceId: Google News items share one sourceId but carry the
 * real publisher name.
 */
function outlets(cluster: StoryCluster): readonly string[] {
  const seen = new Map<string, string>();
  for (const a of cluster.articles) {
    const name = a.sourceName.trim();
    const key = name.toLowerCase();
    if (!seen.has(key)) seen.set(key, name);
  }
  return [...seen.values()];
}

export function outletCount(cluster: StoryCluster): number {
  return outlets(cluster).length;
}

/** "BBC News, CNN +3": the first `max` outlets, then how many are left. */
export function outletSummary(cluster: StoryCluster, max = 2): string {
  const names = outlets(cluster);
  const rest = names.length - max;
  const shown = names.slice(0, max).join(', ');
  return rest > 0 ? `${shown} +${rest}` : shown;
}

export function outletUnit(count: number): string {
  return count === 1 ? 'outlet' : 'outlets';
}
