/**
 * Home feed: category row, full-bleed lead story, search with followed and
 * trending topics, then the remaining stories. The country control lives on the
 * lead panel and opens a bottom sheet.
 */

import { el, render, setText } from '../lib/dom';
import { icon } from '../lib/icons';
import { topbar } from '../components/chrome';
import { nanoBanner } from '../components/nanoBanner';
import { leadPlaceholder, leadStory, type LeadContext } from '../components/leadStory';
import { storyList } from '../components/storyCard';
import { skelRows } from '../components/skeletons';
import { errorCard } from '../components/errorCard';
import { openSheet, optRow } from '../components/sheet';
import { COUNTRIES, CATEGORIES, country } from '../lib/catalog';
import { relativeTime } from '../lib/time';
import { loadRead, readState, type ReadIds } from '../lib/reading';
import { send } from '../lib/messaging';
import { navigate, navEpoch, type AppContext } from '../router';
import type { CountryCode, StoryCluster } from '../../shared/contracts';

// Bumped on every feed (re)load. A category/country switch re-enters load()
// without a navigation, so two loads can be in flight at once; the stale one
// must not render. navEpoch additionally guards navigation away from the feed.
let feedSeq = 0;

export function renderFeed(root: HTMLElement, ctx: AppContext): void {
  const content = el('div', { class: 'content' });
  render(root, topbar('SignalX', 'feed'), nanoBanner(ctx), categoryRow(ctx, content), content);
  void load(content, ctx);
}

/** Category row. Updates in place so focus and scroll position survive a switch. */
function categoryRow(ctx: AppContext, content: HTMLElement): HTMLElement {
  const buttons = CATEGORIES.map((c) =>
    el('button', {
      class: c.id === ctx.category ? 'cat on' : 'cat',
      'aria-pressed': c.id === ctx.category,
      onClick: () => {
        ctx.category = c.id;
        buttons.forEach((b, i) => {
          const on = CATEGORIES[i]?.id === c.id;
          b.classList.toggle('on', on);
          b.setAttribute('aria-pressed', String(on));
        });
        content.scrollTop = 0;
        void load(content, ctx);
      },
    }, [c.label]),
  );
  return el('div', { class: 'cats', role: 'group', 'aria-label': 'Category' }, buttons);
}

function openCountrySheet(ctx: AppContext, content: HTMLElement): void {
  const rows = COUNTRIES.map((c) =>
    optRow(c.name, c.code === ctx.country, () => {
      void selectCountry(ctx, c.code, content, handle);
    }),
  );
  const handle = openSheet('Show news from', rows);
}

async function selectCountry(ctx: AppContext, code: CountryCode, content: HTMLElement, handle: { close: () => void }): Promise<void> {
  ctx.country = code;
  await send({ type: 'settings/patchPrefs', patch: { country: code } });
  handle.close();
  void load(content, ctx);
}

async function load(content: HTMLElement, ctx: AppContext): Promise<void> {
  const token = ++feedSeq;
  const e = navEpoch();
  const lead: LeadContext = {
    place: country(ctx.country).name,
    onChangePlace: () => openCountrySheet(ctx, content),
  };
  render(content, leadPlaceholder(lead, true), findSection([], []), skelRows(3));

  const [feedRes, trendingRes, prefsRes, read] = await Promise.all([
    send({ type: 'feed/get', country: ctx.country, category: ctx.category }),
    send({ type: 'feed/trending', country: ctx.country }),
    send({ type: 'settings/getPrefs' }),
    loadRead(),
  ]);

  // A newer load (category/country switch) or a navigation superseded this one.
  if (token !== feedSeq || navEpoch() !== e) return;

  const find = findSection(
    prefsRes.ok ? prefsRes.value.followedTopics : [],
    trendingRes.ok ? trendingRes.value.topics : [],
  );
  const onRetry = (): void => void load(content, ctx);

  if (!feedRes.ok) {
    render(content, leadPlaceholder(lead, false), errorCard(feedRes.error, { onRetry }), find);
    return;
  }

  const { clusters, fetchedAt, fromCache } = feedRes.value;
  const fresh: LeadContext = { ...lead, freshness: `${fromCache ? 'Saved copy from' : 'Updated'} ${relativeTime(fetchedAt)}` };
  const offline = fromCache
    ? errorCard({ code: 'OFFLINE', message: `Showing headlines saved ${relativeTime(fetchedAt)}. They refresh when you're back online.` }, { onRetry })
    : null;
  showStories({ content, ctx, clusters, read, lead: fresh, offline, find }, prefsRes.ok && prefsRes.value.hideRead);
}

interface FeedParts {
  readonly content: HTMLElement;
  readonly ctx: AppContext;
  readonly clusters: readonly StoryCluster[];
  readonly read: ReadIds;
  readonly lead: LeadContext;
  readonly offline: HTMLElement | null;
  readonly find: HTMLElement;
}

function showStories(f: FeedParts, hideRead: boolean): void {
  const isRead = (c: StoryCluster): boolean => readState(c, f.read).kind === 'read';
  const readCount = f.clusters.filter(isRead).length;
  const [top, ...rest] = hideRead ? f.clusters.filter((c) => !isRead(c)) : f.clusters;
  const toggle = hideRead || readCount > 0 ? readToggle(f, hideRead) : null;

  if (!top) {
    render(f.content, leadPlaceholder(f.lead, false), f.offline, emptyState(readCount), toggle, f.find);
    return;
  }
  const open = (cluster: StoryCluster): void => navigate({ view: 'summary', cluster, summaryType: 'short' });
  render(
    f.content,
    leadStory(top, f.lead, f.ctx.hasProvider ? 'Summarize' : 'See coverage', () => open(top)),
    f.offline,
    f.find,
    rest.length > 0 || toggle
      ? el('div', { class: 'section-row' }, [el('h2', { class: 'section-h' }, ['More stories']), toggle])
      : null,
    rest.length > 0 ? storyList(rest, open, f.read) : null,
  );
}

function readToggle(f: FeedParts, hideRead: boolean): HTMLElement {
  return el('button', { class: 'topic-chip', 'aria-pressed': hideRead, onClick: () => {
    showStories(f, !hideRead);
    void send({ type: 'settings/patchPrefs', patch: { hideRead: !hideRead } });
  } }, ['Hide read']);
}

/** Search, the two shortcuts, then topics. Rows with no topics are left out. */
function findSection(followed: readonly string[], trending: readonly string[]): HTMLElement {
  const status = el('div', { class: 'hint', role: 'status' });
  return el('div', {}, [
    el('button', { class: 'search-input', onClick: () => navigate({ view: 'search' }) }, [
      icon('search', 16),
      el('span', {}, ['Search any topic']),
    ]),
    el('div', { class: 'actions-row', style: 'margin-top:8px;' }, [
      el('button', { class: 'act-btn', onClick: () => navigate({ view: 'briefing' }) }, ["Today's briefing"]),
      pageButton(status),
    ]),
    status,
    topicRow('Following', followed, (topic) => navigate({ view: 'situation', topic })),
    topicRow('Trending', trending, (query) => navigate({ view: 'search', query })),
  ]);
}

/** Reads the article in the current tab and opens it as a story. */
function pageButton(status: HTMLElement): HTMLElement {
  const btn = el('button', { class: 'act-btn', onClick: () => {
    void (async () => {
      const e = navEpoch();
      btn.disabled = true;
      setText(status, 'Reading this page…');
      const res = await send({ type: 'page/read' });
      if (navEpoch() !== e) return;
      btn.disabled = false;
      if (!res.ok) {
        setText(status, res.error.message);
        return;
      }
      navigate({ view: 'summary', cluster: res.value, summaryType: 'short' });
    })();
  } }, ['Summarize this page']);
  return btn;
}

function topicRow(label: string, topics: readonly string[], onPick: (topic: string) => void): HTMLElement | null {
  if (topics.length === 0) return null;
  return el('div', { class: 'topics', role: 'group', 'aria-label': `${label} topics` }, [
    el('span', { class: 'topics-label' }, [label]),
    ...topics.map((t) => el('button', { class: 'topic-chip', onClick: () => onPick(t) }, [t])),
  ]);
}

function emptyState(readCount: number): HTMLElement {
  if (readCount > 0) return el('div', { class: 'empty-state' }, ['You have read every story here. Turn off Hide read to see them again.']);
  return el('div', { class: 'empty-state' }, ['No stories in this category right now. Pick another category above, or change the country.']);
}
