/**
 * Search: debounced query, AI overview (needs a provider), result rows,
 * skeletons, empty + error states. Search itself works without a key.
 *
 * When a provider is configured and a search returns clusters, an AI overview is
 * generated automatically. The overview card mutates in place through skeleton,
 * prose, then error, independently of the result list, so an overview failure
 * never hides the articles. A monotonically increasing sequence token guards
 * against stale overview responses when a newer search has started.
 */

import { el, render, setText } from '../lib/dom';
import { icon } from '../lib/icons';
import { topbar } from '../components/chrome';
import { storyList } from '../components/storyCard';
import { skelRows } from '../components/skeletons';
import { errorCard } from '../components/errorCard';
import { keylessOverviewCard, overviewErrorCard, overviewLoadingCard, overviewResultCard } from '../components/overviewCard';
import { send } from '../lib/messaging';
import { loadRead } from '../lib/reading';
import { isFollowed, toggleFollow } from '../lib/follow';
import { navigate, onLeave, rememberSearch, type AppContext } from '../router';
import type { StoryCluster } from '../../shared/contracts';

const DEBOUNCE_MS = 300;

export function renderSearch(root: HTMLElement, ctx: AppContext, initialQuery = ''): void {
  const content = el('div', { class: 'content' });
  let timer: ReturnType<typeof setTimeout> | undefined;
  // On navigation away, cancel a pending debounced search (and invalidate any
  // in-flight overview token) so it can't fire against a detached container.
  onLeave(() => {
    if (timer) clearTimeout(timer);
    seq.value += 1;
  });
  // Monotonic token: each run() bumps it; pending overview work tied to an old
  // token is discarded so a stale response can never overwrite fresh results.
  const seq = { value: 0 };

  const input = el('input', {
    type: 'search',
    value: initialQuery,
    placeholder: 'Search any topic',
    'aria-label': 'Search any topic',
    onInput: (e) => {
      const value = (e.currentTarget as HTMLInputElement).value;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void run(content, ctx, value, seq), DEBOUNCE_MS);
    },
    onKeyDown: (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (timer) clearTimeout(timer);
        void run(content, ctx, (e.currentTarget as HTMLInputElement).value, seq);
      }
    },
  });

  // X clears the query; if the query is already empty it acts as "back to feed"
  // so the search screen is never a dead end. Escape mirrors the same behavior.
  const dismiss = (): void => {
    if (input.value) {
      if (timer) clearTimeout(timer);
      input.value = '';
      input.focus();
      seq.value += 1; // cancel any in-flight overview
      rememberSearch(null);
      showIdle(content);
    } else {
      navigate({ view: 'feed' });
    }
  };
  const clearBtn = el('button', { class: 'search-clear', 'aria-label': 'Clear search or go back', onClick: dismiss }, [icon('x', 16)]);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      dismiss();
    }
  });

  const bar = el('div', { class: 'search-input' }, [icon('search', 16), input, clearBtn]);

  render(root, topbar('SignalX', 'search'), el('div', { class: 'searchbar' }, [bar]), content);

  input.focus();
  if (initialQuery) void run(content, ctx, initialQuery, seq);
  else showIdle(content);
}

/** Follow/unfollow this query; followed topics appear on the feed. */
function followButton(topic: string, status: HTMLElement): HTMLElement {
  const btn = el('button', { class: 'topic-chip', 'aria-pressed': false, onClick: () => {
    void (async () => {
      const res = await toggleFollow(topic);
      setText(status, res.ok ? '' : res.message);
      if (res.ok) paint(res.followed);
    })();
  } }, []);
  const paint = (followed: boolean): void => {
    btn.textContent = followed ? 'Following' : 'Follow topic';
    btn.setAttribute('aria-pressed', String(followed));
  };
  paint(false);
  void (async () => {
    const prefsRes = await send({ type: 'settings/getPrefs' });
    if (prefsRes.ok) paint(isFollowed(prefsRes.value, topic));
  })();
  return btn;
}

function showIdle(content: HTMLElement): void {
  render(content, el('div', { class: 'empty-state' }, ['Type a topic, person or place to see coverage from the past 7 days. Follow a search to keep it on your feed.']));
}

interface Seq { value: number }

async function run(content: HTMLElement, ctx: AppContext, query: string, seq: Seq): Promise<void> {
  const token = (seq.value += 1);
  const trimmed = query.trim();
  rememberSearch(trimmed || null);
  if (!trimmed) {
    showIdle(content);
    return;
  }
  render(content, skelRows(4));

  const [res, read] = await Promise.all([
    send({ type: 'search/query', query: trimmed, country: ctx.country }),
    loadRead(),
  ]);
  if (token !== seq.value) return; // a newer search superseded this one
  if (!res.ok) {
    render(content, errorCard(res.error, { onRetry: () => void run(content, ctx, trimmed, seq) }));
    return;
  }

  const { clusters, totalArticles } = res.value;
  if (clusters.length === 0) {
    render(content, el('div', { class: 'empty-state' }, [`Nothing about "${trimmed}" in the past 7 days. Try fewer or broader words.`]));
    return;
  }

  // The overview card is a stable node so it can mutate in place while the
  // result list below stays mounted regardless of overview outcome.
  const followStatus = el('div', { class: 'hint', role: 'status' });
  const overview = el('div', { style: 'margin-top:16px;' });
  render(
    content,
    el('div', { class: 'gen-meta' }, [
      el('span', {}, [`${totalArticles} article${totalArticles === 1 ? '' : 's'} from the past 7 days`]),
      el('span', { style: 'margin-left:auto;' }, [followButton(trimmed, followStatus)]),
    ]),
    followStatus,
    overview,
    storyList(clusters, (cluster) => navigate({ view: 'summary', cluster, summaryType: 'short' }), read),
  );

  if (!ctx.hasProvider) {
    render(overview, keylessOverviewCard(clusters.length));
    return;
  }
  void generateOverview(overview, trimmed, clusters, token, seq);
}

async function generateOverview(
  host: HTMLElement,
  query: string,
  clusters: readonly StoryCluster[],
  token: number,
  seq: Seq,
): Promise<void> {
  render(host, overviewLoadingCard());

  const res = await send({
    type: 'search/overview',
    query,
    clusterIds: clusters.map((c) => c.id),
  });
  if (token !== seq.value) return; // stale: a newer search is in flight

  if (!res.ok) {
    render(host, overviewErrorCard(res.error, () => void generateOverview(host, query, clusters, token, seq)));
    return;
  }
  render(host, overviewResultCard(res.value.overview, res.value.model, res.value.estCostUsd, res.value.cached));
}
