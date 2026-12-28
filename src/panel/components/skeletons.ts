/** Skeleton loaders. Inline style is used only for the dynamic width/height. */

import { el } from '../lib/dom';

export function skelLine(width: string, height = '12px', marginBottom = '8px'): HTMLElement {
  return el('div', { class: 'skel', style: `height:${height}; width:${width}; margin-bottom:${marginBottom};` });
}

/** N placeholder rows matching the story list layout. */
export function skelRows(count: number): HTMLElement {
  const rows = Array.from({ length: count }, () =>
    el('div', { class: 'story' }, [
      el('div', { class: 'story-main' }, [skelLine('96%', '16px', '4px'), skelLine('64%', '16px', '8px'), skelLine('40%', '12px', '0')]),
    ]),
  );
  return el('div', { 'aria-label': 'Loading stories', role: 'status' }, rows);
}
