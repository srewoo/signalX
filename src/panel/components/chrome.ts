/** Shared header chrome: top bar with logo + labelled nav, and the back bar. */

import { el } from '../lib/dom';
import { icon, type IconName } from '../lib/icons';
import { navigate, type NavTab } from '../router';

interface NavItem {
  readonly tab: NavTab;
  readonly glyph: IconName;
  readonly label: string;
}

const NAV: readonly NavItem[] = [
  { tab: 'feed', glyph: 'home', label: 'Feed' },
  { tab: 'search', glyph: 'search', label: 'Search' },
  { tab: 'saved', glyph: 'bookmark', label: 'Saved' },
  { tab: 'settings', glyph: 'settings', label: 'Settings' },
];

function navRail(active: NavTab | null): HTMLElement {
  const buttons = NAV.map((item) => {
    const btn = el('button', {
      class: item.tab === active ? 'nav-ico on' : 'nav-ico',
      onClick: () => navigate({ view: item.tab }),
    }, [icon(item.glyph, 20), el('span', {}, [item.label])]);
    if (item.tab === active) btn.setAttribute('aria-current', 'page');
    return btn;
  });
  return el('nav', { class: 'nav-rail', 'aria-label': 'Primary' }, buttons);
}

/** Top bar with the SignalX logo, title, and the nav rail (used on root views). */
export function topbar(title: string, active: NavTab | null): HTMLElement {
  return el('header', { class: 'topbar' }, [
    el('div', { class: 'logo' }),
    el('div', { class: 'title' }, [title]),
    el('div', { class: 'spacer' }),
    navRail(active),
  ]);
}

export interface BackbarOptions {
  readonly title?: string;
  readonly actions?: readonly HTMLElement[];
}

/** Top bar variant with a Back control, optional title and trailing actions. */
export function backbar(label: string, onBack: () => void, opts: BackbarOptions = {}): HTMLElement {
  return el('header', { class: 'topbar' }, [
    el('button', { class: 'back-row', 'aria-label': label === 'Back' ? 'Back' : `Back to ${label}`, onClick: onBack }, [
      icon('chevron-left', 20),
      el('span', {}, [label]),
    ]),
    opts.title ? el('div', { class: 'title' }, [opts.title]) : null,
    el('div', { class: 'spacer' }),
    ...(opts.actions ?? []),
  ]);
}
