import type { StoryCluster } from '../../shared/contracts';
import { send } from './messaging';

/** Read and unread stories. Tracked per article, so later coverage shows as new. */

export type ReadIds = ReadonlySet<string>;

export type ReadState =
  | { readonly kind: 'unread' }
  | { readonly kind: 'read' }
  /** Opened before, and this many articles have joined since. */
  | { readonly kind: 'updated'; readonly added: number };

export async function loadRead(): Promise<ReadIds> {
  const res = await send({ type: 'reading/list' });
  return new Set(res.ok ? res.value.articleIds : []);
}

export function markRead(cluster: StoryCluster): void {
  void send({ type: 'reading/mark', articleIds: cluster.articles.map((a) => a.id) });
}

export function readState(cluster: StoryCluster, read: ReadIds): ReadState {
  const added = cluster.articles.filter((a) => !read.has(a.id)).length;
  if (added === cluster.articles.length) return { kind: 'unread' };
  return added === 0 ? { kind: 'read' } : { kind: 'updated', added };
}
