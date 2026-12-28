/** AI text with its [n] citations turned into buttons that open the article. */

import { el } from '../lib/dom';
import { send } from '../lib/messaging';
import { splitCitations } from '../../shared/citations';
import type { CitedSource } from '../../shared/contracts';

export function cited(text: string, sources: readonly CitedSource[] | undefined): readonly (Node | string)[] {
  return splitCitations(text).flatMap((part): (Node | string)[] => {
    if ('text' in part) return [part.text];
    const source = sources?.[part.cite - 1];
    return source ? [citeButton(part.cite, source)] : [];
  });
}

function citeButton(n: number, source: CitedSource): HTMLElement {
  return el('button', {
    class: 'cite',
    title: `${source.sourceName}: ${source.title}`,
    'aria-label': `Source ${n}: ${source.sourceName}. Opens in a background tab`,
    onClick: () => void send({ type: 'tabs/openSources', urls: [source.url] }),
  }, [String(n)]);
}
