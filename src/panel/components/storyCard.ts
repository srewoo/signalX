/**
 * One story in a list: headline on the left, outlet count on the right. The
 * headline button is the only control; CSS stretches its hit area over the row.
 */

import { el } from '../lib/dom';
import { readState, type ReadIds, type ReadState } from '../lib/reading';
import { relativeTime } from '../lib/time';
import { outletCount, outletSummary, outletUnit } from '../../shared/coverage';
import type { StoryCluster } from '../../shared/contracts';

function readLabel(state: ReadState): string | null {
  if (state.kind === 'read') return 'Read';
  if (state.kind === 'updated') return `${state.added} new since you read it`;
  return null;
}

export function storyCard(cluster: StoryCluster, onOpen: () => void, read: ReadIds = new Set()): HTMLElement {
  const count = outletCount(cluster);
  const state = readState(cluster, read);
  const label = readLabel(state);
  return el('article', { class: state.kind === 'read' ? 'story read' : 'story' }, [
    el('div', { class: 'story-main' }, [
      el('h3', {}, [el('button', { class: 'card-open', onClick: onOpen }, [cluster.headline])]),
      el('div', { class: 'meta' }, [
        el('span', { class: 'src' }, [outletSummary(cluster)]),
        el('span', {}, [relativeTime(cluster.newestAt)]),
        label ? el('span', { class: 'src' }, [label]) : null,
      ]),
    ]),
    // A "1" on every single-outlet row would bury the stories that have reach.
    count > 1
      ? el('div', { class: 'story-count' }, [el('b', {}, [String(count)]), outletUnit(count)])
      : null,
  ]);
}

export function storyList(
  clusters: readonly StoryCluster[],
  onOpen: (c: StoryCluster) => void,
  read?: ReadIds,
): HTMLElement {
  return el('div', {}, clusters.map((c) => storyCard(c, () => onOpen(c), read)));
}
