/**
 * Situation view for a followed topic: leads with how many stories are new,
 * then the topic's clusters newest first, split into new and earlier, with a
 * key-gated AI brief of just the new clusters. Last-check time is per-device
 * (localStorage): a reading convenience, not synced state.
 */

import { el, render } from '../lib/dom';
import { backbar } from '../components/chrome';
import { bigNumber } from '../components/leadStory';
import { storyList } from '../components/storyCard';
import { skelRows } from '../components/skeletons';
import { errorCard } from '../components/errorCard';
import { keylessOverviewCard, overviewErrorCard, overviewLoadingCard, overviewResultCard } from '../components/overviewCard';
import { loadRead } from '../lib/reading';
import { send } from '../lib/messaging';
import { relativeTime, splitSince } from '../lib/time';
import { navigate, navEpoch, type AppContext } from '../router';
import type { StoryCluster } from '../../shared/contracts';

const SEEN_PREFIX = 'signalx-situation-seen:';
const BRIEF_LABEL = "What's new";

function readSeen(topic: string): string | null {
  try {
    return localStorage.getItem(SEEN_PREFIX + topic.toLowerCase());
  } catch {
    return null; // storage blocked: every visit behaves like the first
  }
}

function markSeen(topic: string): void {
  try {
    localStorage.setItem(SEEN_PREFIX + topic.toLowerCase(), new Date().toISOString());
  } catch {
    /* see readSeen */
  }
}

export function renderSituation(root: HTMLElement, ctx: AppContext, topic: string): void {
  const content = el('div', { class: 'content' });
  render(root, backbar('Feed', () => navigate({ view: 'feed' }), { title: topic }), content);
  void load(content, ctx, topic);
}

async function load(content: HTMLElement, ctx: AppContext, topic: string): Promise<void> {
  const e = navEpoch();
  render(content, skelRows(4));
  const [res, read] = await Promise.all([
    send({ type: 'search/query', query: topic, country: ctx.country }),
    loadRead(),
  ]);
  if (navEpoch() !== e) return;
  if (!res.ok) {
    render(content, errorCard(res.error, { onRetry: () => void load(content, ctx, topic) }));
    return;
  }

  const since = readSeen(topic);
  const { fresh, earlier } = splitSince(res.value.clusters, since);
  const brief = el('div', { style: 'margin-top:16px;' });
  const open = (cluster: StoryCluster): void => navigate({ view: 'summary', cluster, summaryType: 'short' });
  const window = since ? `since you last checked, ${relativeTime(since)}` : 'in the last 24 hours';
  render(
    content,
    bigNumber(String(fresh.length), `new ${window}`),
    brief,
    fresh.length > 0 ? storyList(fresh, open, read) : null,
    earlier.length > 0 ? el('h2', { class: 'section-h' }, ['Earlier']) : null,
    earlier.length > 0 ? storyList(earlier, open, read) : null,
  );
  markSeen(topic);

  if (fresh.length === 0) return;
  if (!ctx.hasProvider) {
    render(brief, keylessOverviewCard(fresh.length));
    return;
  }
  // Most-covered first (stable sort keeps newest-first among ties): small-budget
  // models like Nano only see the first few, so give them the biggest stories.
  const ranked = [...fresh].sort((a, b) => b.articles.length - a.articles.length);
  void loadBrief(brief, topic, ranked, e);
}

async function loadBrief(host: HTMLElement, topic: string, fresh: readonly StoryCluster[], e: number): Promise<void> {
  render(host, overviewLoadingCard(BRIEF_LABEL));
  const res = await send({ type: 'search/overview', query: topic, clusterIds: fresh.map((c) => c.id), mode: 'latest' });
  if (navEpoch() !== e) return;
  if (!res.ok) {
    render(host, overviewErrorCard(res.error, () => void loadBrief(host, topic, fresh, e)));
    return;
  }
  const { overview, model, estCostUsd, cached, clustersUsed } = res.value;
  render(
    host,
    overviewResultCard(overview, model, estCostUsd, cached, BRIEF_LABEL),
    clustersUsed < fresh.length
      ? el('div', { class: 'hint' }, [`Covers the ${clustersUsed} most-covered of ${fresh.length} new stories.`])
      : null,
  );
}
