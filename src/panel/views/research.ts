/**
 * Opt-in "Research background" block for the summary view. Shown only for
 * providers with hosted web search; each click is one paid grounded call
 * (search fee + tokens, counted against the spending cap). Model output and
 * web titles are inserted strictly as text; links open via the background,
 * which re-validates them.
 */

import { el, render } from '../lib/dom';
import { icon } from '../lib/icons';
import { send } from '../lib/messaging';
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

function idle(box: HTMLElement, cluster: StoryCluster): void {
  render(
    box,
    el('div', { class: 'section-h' }, ['Background research']),
    el('p', { class: 'hint' }, ['Searches the web for earlier events and checks key claims. Uses a paid web-search call on your AI key.']),
    el('button', { class: 'act-btn', style: 'width:100%;', onClick: () => void run(box, cluster) }, [
      icon('search', 15), el('span', {}, ['Research background']),
    ]),
  );
}

async function run(box: HTMLElement, cluster: StoryCluster): Promise<void> {
  render(box, el('div', { class: 'section-h' }, ['Background research']), el('p', { class: 'hint', 'aria-live': 'polite' }, ['Searching the web…']));
  const res = await send({ type: 'research/get', clusterId: cluster.id, cluster });
  if (!res.ok) {
    render(
      box,
      el('div', { class: 'section-h' }, ['Background research']),
      el('p', { class: 'hint' }, [res.error.message]),
      el('button', { class: 'act-btn', onClick: () => void run(box, cluster) }, ['Try again']),
    );
    return;
  }
  done(box, res.value);
}

function done(box: HTMLElement, r: Research): void {
  const links = r.sources.map((s) =>
    el('button', { class: 'src-row', 'aria-label': `Open ${s.title}`, onClick: () => {
      void send({ type: 'tabs/openSources', urls: [s.url] });
    } }, [
      el('div', { class: 's-body' }, [
        el('div', { class: 's-name' }, [new URL(s.url).hostname]),
        el('div', { class: 's-title' }, [s.title]),
      ]),
      icon('external-link', 14),
    ]),
  );
  const cost = r.cached ? 'cached' : `${r.model} · ~$${r.estCostUsd.toFixed(3)}`;
  render(
    box,
    el('div', { class: 'section-h' }, ['Background research']),
    el('div', { class: 'sum-block' }, [el('p', {}, [r.background])]),
    el('div', { class: 'hint', style: 'margin-bottom:6px;' }, [`Web sources · ${cost}`]),
    ...(links.length > 0 ? links : [el('p', { class: 'hint' }, ['No sources were cited — treat this as unverified.'])]),
  );
}
