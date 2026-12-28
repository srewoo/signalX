/**
 * Daily briefing: the most-covered stories of the day plus the biggest one in
 * each followed topic, with a short written brief when AI is set up.
 */

import { el, render } from '../lib/dom';
import { backbar } from '../components/chrome';
import { bigNumber } from '../components/leadStory';
import { storyCard, storyList } from '../components/storyCard';
import { skelRows } from '../components/skeletons';
import { errorCard } from '../components/errorCard';
import { keylessOverviewCard, overviewErrorCard, overviewLoadingCard, overviewResultCard } from '../components/overviewCard';
import { send } from '../lib/messaging';
import { loadRead } from '../lib/reading';
import { navigate, navEpoch, type AppContext } from '../router';
import { briefingRow } from './settingsAlerts';
import type { StoryCluster } from '../../shared/contracts';

const LABEL = 'The day in brief';

export function renderBriefing(root: HTMLElement, ctx: AppContext): void {
  const content = el('div', { class: 'content' });
  render(root, backbar('Feed', () => navigate({ view: 'feed' }), { title: "Today's briefing" }), content);
  void load(content, ctx);
}

async function load(content: HTMLElement, ctx: AppContext): Promise<void> {
  const e = navEpoch();
  render(content, el('p', { class: 'hint', role: 'status' }, ["Collecting the day's main stories…"]), skelRows(4));
  const [res, prefs, read] = await Promise.all([
    send({ type: 'briefing/get', country: ctx.country }),
    send({ type: 'settings/getPrefs' }),
    loadRead(),
  ]);
  if (navEpoch() !== e) return;
  if (!res.ok) {
    render(content, errorCard(res.error, { onRetry: () => void load(content, ctx) }));
    return;
  }
  const { stories, topics } = res.value;
  const all = [...stories, ...topics.map((t) => t.story)];
  if (all.length === 0) {
    render(content, el('div', { class: 'empty-state' }, ['No stories to brief you on yet. Try again later, or change the country on the feed.']));
    return;
  }
  const open = (cluster: StoryCluster): void => navigate({ view: 'summary', cluster, summaryType: 'short' });
  const prose = el('div', { style: 'margin-top:16px;' });
  render(
    content,
    bigNumber(String(all.length), all.length === 1 ? 'story to know today' : 'stories to know today'),
    prose,
    storyList(stories, open, read),
    topics.length > 0 ? el('h2', { class: 'section-h' }, ['From topics you follow']) : null,
    ...topics.map(({ topic, story }) => el('section', { class: 'brief-topic', 'aria-label': topic }, [
      el('div', { class: 'topics-label' }, [topic]),
      storyCard(story, () => open(story), read),
    ])),
    prefs.ok ? el('div', { style: 'margin-top:24px;' }, [briefingRow(prefs.value)]) : null,
  );
  if (ctx.hasProvider) void loadProse(prose, all, e);
  else render(prose, keylessOverviewCard(all.length));
}

async function loadProse(host: HTMLElement, stories: readonly StoryCluster[], e: number): Promise<void> {
  render(host, overviewLoadingCard(LABEL));
  const res = await send({ type: 'search/overview', query: "Today's main stories", clusterIds: stories.map((c) => c.id), mode: 'briefing' });
  if (navEpoch() !== e) return;
  if (!res.ok) {
    render(host, overviewErrorCard(res.error, () => void loadProse(host, stories, e)));
    return;
  }
  const { overview, model, estCostUsd, cached, clustersUsed } = res.value;
  render(
    host,
    overviewResultCard(overview, model, estCostUsd, cached, LABEL),
    clustersUsed < stories.length
      ? el('div', { class: 'hint' }, [`Written from the first ${clustersUsed} of ${stories.length} stories.`])
      : null,
  );
}
