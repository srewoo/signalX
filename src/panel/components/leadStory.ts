/**
 * Full-bleed lead story. Leads with the number that ranks the feed (how many
 * outlets carry the story), then the headline, then details on a glass strip.
 */

import { el } from '../lib/dom';
import { icon } from '../lib/icons';
import { skelLine } from './skeletons';
import { relativeTime } from '../lib/time';
import { outletCount, outletSummary, outletUnit } from '../../shared/coverage';
import type { StoryCluster } from '../../shared/contracts';

export interface LeadContext {
  readonly place: string;
  readonly onChangePlace: () => void;
  /** "Updated 3 min ago"; omitted while loading. */
  readonly freshness?: string;
}

function topLine(ctx: LeadContext): HTMLElement {
  return el('div', { class: 'lead-top' }, [
    el('button', { class: 'lead-place', 'aria-label': `Change country, now ${ctx.place}`, onClick: ctx.onChangePlace }, [
      icon('globe', 16),
      el('span', {}, [ctx.place]),
    ]),
    ctx.freshness ? el('span', {}, [ctx.freshness]) : null,
  ]);
}

/** The panel's recurring motif: one large figure and what it counts. */
export function bigNumber(value: string, unit: string): HTMLElement {
  return el('div', { class: 'big-number' }, [el('b', {}, [value]), el('span', {}, [unit])]);
}

export function leadStory(cluster: StoryCluster, ctx: LeadContext, cta: string, onOpen: () => void): HTMLElement {
  const count = outletCount(cluster);
  return el('section', { class: 'lead', 'aria-label': 'Lead story' }, [
    topLine(ctx),
    count > 1 ? bigNumber(String(count), `${outletUnit(count)} on this story`) : null,
    el('h2', {}, [cluster.headline]),
    el('div', { class: 'lead-glass' }, [
      el('div', { class: 'lead-who' }, [
        el('strong', {}, [outletSummary(cluster)]),
        relativeTime(cluster.newestAt),
      ]),
      el('button', { class: 'lead-cta', 'aria-label': `${cta}: ${cluster.headline}`, onClick: onOpen }, [cta]),
    ]),
  ]);
}

/** Same frame without a story: loading placeholder, or just the country control. */
export function leadPlaceholder(ctx: LeadContext, loading: boolean): HTMLElement {
  return el('section', { class: 'lead', 'aria-label': loading ? 'Loading lead story' : 'Feed location' }, [
    topLine(ctx),
    ...(loading
      ? [skelLine('64px', '48px', '16px'), skelLine('100%', '20px', '8px'), skelLine('72%', '20px', '24px'), skelLine('100%', '56px', '0')]
      : []),
  ]);
}
