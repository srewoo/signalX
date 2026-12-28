/**
 * Opt-in background research block for the summary view. Shown only for
 * providers with hosted web search; each click is one paid grounded call
 * (search fee + tokens, counted against the spending cap). Model output and
 * web titles are inserted strictly as text; links open via the background,
 * which re-validates them.
 */

import { el, render } from '../lib/dom';
import { icon } from '../lib/icons';
import { cited } from '../components/cited';
import { send } from '../lib/messaging';
import { sourceRow } from './sources';
import { RESEARCH_PROVIDERS, type Research, type StoryCluster } from '../../shared/contracts';

export function researchSection(cluster: StoryCluster): HTMLElement {
  const box = el('div', {});
  void (async () => {
    const res = await send({ type: 'settings/getProvider' });
    if (!res.ok || !res.value || !RESEARCH_PROVIDERS.includes(res.value.provider)) return;
    idle(box, cluster);
  })();
  return box;
}

const heading = (): HTMLElement => el('h3', { class: 'section-h' }, ['Background research']);

function runButton(label: string, box: HTMLElement, cluster: StoryCluster): HTMLElement {
  return el('div', { class: 'actions-row', style: 'margin-top:8px;' }, [
    el('button', { class: 'act-btn', onClick: () => void run(box, cluster) }, [icon('search', 16), el('span', {}, [label])]),
  ]);
}

function idle(box: HTMLElement, cluster: StoryCluster): void {
  render(
    box,
    heading(),
    el('p', { class: 'hint' }, ['Searches the web for earlier events and checks key claims. Uses a paid web-search call on your AI key.']),
    runButton('Research this story', box, cluster),
  );
}

async function run(box: HTMLElement, cluster: StoryCluster): Promise<void> {
  render(box, heading(), el('p', { class: 'hint', 'aria-live': 'polite' }, ['Searching the web…']));
  const res = await send({ type: 'research/get', clusterId: cluster.id, cluster });
  if (!res.ok) {
    render(box, heading(), el('p', { class: 'hint', role: 'alert' }, [res.error.message]), runButton('Try again', box, cluster));
    return;
  }
  done(box, res.value);
}

function done(box: HTMLElement, r: Research): void {
  const cost = r.cached ? 'saved result, no cost' : `${r.model}, about $${r.estCostUsd.toFixed(3)}`;
  render(
    box,
    heading(),
    el('div', { class: 'sum-block' }, [el('p', {}, cited(r.background, r.sources.map((s) => ({ ...s, sourceName: new URL(s.url).hostname }))))]),
    el('div', { class: 'hint' }, [`Web sources (${cost})`]),
    ...(r.sources.length > 0
      ? r.sources.map((s) => sourceRow(new URL(s.url).hostname, s.title, s.url))
      : [el('p', { class: 'hint' }, ['No sources were cited, so treat this as unverified.'])]),
  );
}
