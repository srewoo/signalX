/**
 * Sources list: one row per article, each opens in a background tab, plus an
 * "Open all" bulk action. sourceRow is shared with the summary and research views.
 */

import { el, render } from '../lib/dom';
import { icon } from '../lib/icons';
import { backbar } from '../components/chrome';
import { shortAge } from '../lib/time';
import { send } from '../lib/messaging';
import { navigate } from '../router';
import type { StoryCluster } from '../../shared/contracts';

export function renderSources(root: HTMLElement, cluster: StoryCluster): void {
  const content = el('div', { class: 'content' });
  const bar = backbar('Summary', () => navigate({ view: 'summary', cluster, summaryType: 'short' }), {
    title: `Articles (${cluster.articles.length})`,
  });
  render(root, bar, content);
  if (cluster.articles.length === 0) {
    render(content, el('div', { class: 'empty-state' }, ['This story has no articles to open.']));
    return;
  }
  render(
    content,
    el('p', { class: 'hint' }, ['Articles open in background tabs, so you keep your place here.']),
    articleRows(cluster),
  );
}

/** Every article in a cluster, with the bulk action when there is more than one. */
export function articleRows(cluster: StoryCluster): HTMLElement {
  const { articles } = cluster;
  return el('div', {}, [
    ...articles.map((a) => sourceRow(`${a.sourceName}, ${shortAge(a.publishedAt)}`, a.title, a.url)),
    articles.length > 1
      ? el('div', { class: 'actions-row', style: 'margin-top:16px;' }, [
          el('button', { class: 'act-btn', onClick: () => void open(articles.map((a) => a.url)) }, [`Open all ${articles.length} in background tabs`]),
        ])
      : null,
  ]);
}

export function sourceRow(byline: string, title: string, url: string): HTMLElement {
  return el('button', { class: 'src-row', title: 'Opens in a background tab', onClick: () => void open([url]) }, [
    el('div', { class: 's-body' }, [
      el('div', { class: 's-title' }, [title]),
      el('div', { class: 's-name' }, [byline]),
    ]),
    icon('external-link', 16),
  ]);
}

async function open(urls: readonly string[]): Promise<void> {
  await send({ type: 'tabs/openSources', urls });
}
