/**
 * Situation view for a followed topic: the topic's story clusters newest first,
 * split into "New since last check" and "Earlier", with a key-gated AI brief of
 * just the new clusters. Last-check time is per-device (localStorage) — it is a
 * reading convenience, not synced state.
 */

import { el, render } from '../lib/dom';
import { backbar } from '../components/chrome';
import { skelCards } from '../components/skeletons';
import { errorCard } from '../components/errorCard';
import { send } from '../lib/messaging';
import { relativeTime, splitSince } from '../lib/time';
import { navigate, navEpoch, type AppContext } from '../router';
import { keylessOverviewCard, overviewErrorCard, overviewLoadingCard, overviewResultCard, resultList } from './search';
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
  render(root, backbar('Feed', () => navigate({ view: 'feed' })), content);
  void load(content, ctx, topic);
}

async function load(content: HTMLElement, ctx: AppContext, topic: string): Promise<void> {
  const e = navEpoch();
  render(content, skelCards(3));
  const res = await send({ type: 'search/query', query: topic, country: ctx.country });
  if (navEpoch() !== e) return;
  if (!res.ok) {
    render(content, errorCard(res.error, { onRetry: () => void load(content, ctx, topic) }));
    return;
  }

  const since = readSeen(topic);
  const { fresh, earlier } = splitSince(res.value.clusters, since);
  const brief = el('div', {});
  render(
    content,
    el('h3', { class: 'summary-title', style: 'font-size:15px;' }, [`★ ${topic}`]),
    el('div', { class: 'section-h' }, [
      since ? `New since your last check (${relativeTime(since)})` : 'New in the last 24 hours',
      el('span', { class: 'meta-right' }, [String(fresh.length)]),
    ]),
    brief,
    fresh.length > 0 ? resultList(fresh) : el('div', { class: 'empty-state' }, ['Nothing new since your last check.']),
    earlier.length > 0 ? el('div', { class: 'section-h' }, ['Earlier']) : null,
    earlier.length > 0 ? resultList(earlier) : null,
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
      ? el('div', { class: 'hint', style: 'margin:-4px 0 8px;' }, [
          `Brief covers the ${clustersUsed} most-covered of ${fresh.length} new stories.`,
        ])
      : null,
  );
}
