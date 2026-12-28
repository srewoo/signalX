/**
 * Source comparison: common facts, each outlet's perspective with its lean and
 * ownership, coverage differences, feedback row. Loading + error states.
 */

import { el, render } from '../lib/dom';
import { backbar } from '../components/chrome';
import { errorCard } from '../components/errorCard';
import { cited } from '../components/cited';
import { feedbackRow } from '../components/feedbackRow';
import { skelLine } from '../components/skeletons';
import { send } from '../lib/messaging';
import { navigate, navEpoch, type AppContext } from '../router';
import { LEAN_DISCLAIMER, OWNERSHIP_LABELS, blindspot, coverageSpread, leanLabel, leanOf, outletId, ownershipOf } from '../../shared/lean';
import type { CitedSource, StoryCluster } from '../../shared/contracts';

const toSettings = (): void => navigate({ view: 'settings' });

export function renderCompare(root: HTMLElement, ctx: AppContext, cluster: StoryCluster): void {
  const content = el('div', { class: 'content' });
  render(root, backbar('Summary', () => navigate({ view: 'summary', cluster, summaryType: 'short' }), { title: 'Compare' }), content);
  void load(content, ctx, cluster);
}

async function load(content: HTMLElement, ctx: AppContext, cluster: StoryCluster): Promise<void> {
  const e = navEpoch();
  render(content, headline(cluster), loadingSkeleton());
  const [res, roster] = await Promise.all([
    send({ type: 'compare/get', clusterId: cluster.id, cluster }),
    rosterFor(cluster, ctx),
  ]);
  if (navEpoch() !== e) return; // navigated away while comparing
  if (!res.ok) {
    render(content, headline(cluster), errorCard(res.error, {
      onRetry: () => void load(content, ctx, cluster),
      onUpdateKey: toSettings,
      onSwitchModel: toSettings,
      onSwitchProvider: toSettings,
    }));
    return;
  }
  const cmp = res.value;
  render(
    content,
    headline(cluster),
    spreadLine(cluster, roster),
    listBlock('What every outlet agrees on', cmp.commonFacts, 'The AI found no fact shared by every outlet.', cmp.sources),
    el('h3', { class: 'section-h' }, ['How each outlet tells it']),
    ...perspectives(cmp.perspectives, cluster),
    el('div', { class: 'sum-block' }, [
      el('h4', {}, ['Where coverage differs']),
      el('p', {}, cited(cmp.coverageDifferences || 'No notable differences.', cmp.sources)),
    ]),
    feedbackRow({ clusterId: cluster.id, target: 'comparison' }),
    el('p', { class: 'hint' }, [LEAN_DISCLAIMER]),
  );
}

function headline(cluster: StoryCluster): HTMLElement {
  return el('h2', { class: 'summary-title' }, [cluster.headline]);
}

/** Lean of the outlets on this story, and which side is missing if any. */
function spreadLine(cluster: StoryCluster, roster: readonly string[] | undefined): HTMLElement | null {
  const ids = [...new Set(cluster.articles.map(outletId))];
  const spread = coverageSpread(ids);
  const gap = blindspot(ids, roster);
  if (!spread && !gap) return null;
  return el('div', { style: 'margin-bottom:24px;' }, [
    spread ? el('p', { class: 'hint' }, [spread]) : null,
    gap ? el('p', { class: 'hint' }, [el('strong', {}, [gap])]) : null,
  ]);
}

/**
 * Outlets the feed could have shown. A search draws on every publisher, so it
 * has no roster and any missing side counts.
 */
async function rosterFor(cluster: StoryCluster, ctx: AppContext): Promise<readonly string[] | undefined> {
  if (cluster.articles.some((a) => a.sourceId === 'gnews')) return undefined;
  const res = await send({ type: 'sources/roster', country: ctx.country });
  return res.ok ? res.value.map((r) => r.sourceId) : [];
}

/** Best effort: the AI names outlets in its own words. */
function sourceIdFor(sourceName: string, cluster: StoryCluster): string {
  const n = sourceName.trim().toLowerCase();
  const hit = cluster.articles.find((a) => a.sourceName.trim().toLowerCase() === n);
  return outletId(hit ?? { sourceId: '', sourceName });
}

function listBlock(title: string, items: readonly string[], empty: string, sources?: readonly CitedSource[]): HTMLElement {
  return el('div', { class: 'sum-block' }, [
    el('h4', {}, [title]),
    items.length > 0 ? el('ul', {}, items.map((f) => el('li', {}, cited(f, sources)))) : el('p', { class: 'hint' }, [empty]),
  ]);
}

function perspectives(
  items: readonly { sourceName: string; perspective: string }[],
  cluster: StoryCluster,
): readonly HTMLElement[] {
  if (items.length === 0) return [el('p', { class: 'empty-state' }, ['The AI could not separate the outlets on this story.'])];
  return items.map((p) => {
    const sourceId = sourceIdFor(p.sourceName, cluster);
    const lean = leanOf(sourceId);
    const ownership = ownershipOf(sourceId);
    const tags: string[] = [];
    if (lean !== 'unrated') tags.push(leanLabel(lean));
    if (ownership !== 'private') tags.push(OWNERSHIP_LABELS[ownership]);
    return el('div', { class: 'persp' }, [
      el('div', { class: 'ph' }, [p.sourceName, tags.length > 0 ? el('span', {}, [` ${tags.join(', ')}`]) : null]),
      el('p', {}, [p.perspective]),
    ]);
  });
}

function loadingSkeleton(): HTMLElement {
  return el('div', { role: 'status', 'aria-label': 'Comparing outlets' }, [
    el('p', { class: 'gen-live', style: 'margin-bottom:16px;' }, ['Comparing outlets…']),
    ...['88%', '96%', '72%', '92%', '80%'].map((w) => skelLine(w, '16px', '8px')),
  ]);
}
