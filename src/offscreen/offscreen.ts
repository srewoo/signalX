import { Readability } from '@mozilla/readability';
import { assembleExcerpt } from './extractCore';

/**
 * Offscreen document: the only extension context with DOMParser. Receives raw
 * article HTML from the background worker, extracts readable prose, replies
 * with a bounded excerpt. HTML is parsed inert (DOMParser never executes
 * scripts or loads subresources) and only TEXT leaves this context.
 */

export const OFFSCREEN_TARGET = 'signalx-offscreen';

interface ExtractMessage {
  readonly target: typeof OFFSCREEN_TARGET;
  readonly type: 'extract';
  readonly html: string;
  readonly maxChars: number;
}

function isExtractMessage(msg: unknown): msg is ExtractMessage {
  if (typeof msg !== 'object' || msg === null) return false;
  const m = msg as Record<string, unknown>;
  return (
    m.target === OFFSCREEN_TARGET &&
    m.type === 'extract' &&
    typeof m.html === 'string' &&
    typeof m.maxChars === 'number'
  );
}

const STRIP_SELECTOR =
  'script, style, noscript, iframe, svg, nav, header, footer, aside, form, button, figure';

/** Paragraph texts of the most prose-dense container (article > main > body). */
function paragraphsOf(doc: Document): readonly string[] {
  const candidates = [
    ...doc.querySelectorAll('article'),
    ...doc.querySelectorAll('main, [role="main"]'),
    doc.body,
  ].filter((n): n is HTMLElement => n !== null);

  let best: { score: number; texts: readonly string[] } = { score: 0, texts: [] };
  for (const node of candidates) {
    const texts = [...node.querySelectorAll('p')].map((p) => p.textContent ?? '');
    const score = texts.reduce((acc, t) => acc + t.length, 0);
    if (score > best.score) best = { score, texts };
  }
  return best.texts;
}

// Below this, Readability probably grabbed a teaser/paywall stub — use the
// paragraph-density heuristic instead.
const MIN_READABLE_CHARS = 400;

/**
 * Mozilla Readability (Firefox Reader View's engine) first; it handles far
 * more layouts than the paragraph-density heuristic. Its output HTML is
 * re-parsed inert and only paragraph TEXT is kept. Readability mutates the
 * document it is given, so the fallback parses a fresh copy.
 */
function readabilityParagraphs(html: string): readonly string[] {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const article = new Readability(doc, { charThreshold: MIN_READABLE_CHARS }).parse();
  if (!article?.content || (article.textContent ?? '').trim().length < MIN_READABLE_CHARS) return [];
  const clean = new DOMParser().parseFromString(article.content, 'text/html');
  return [...clean.querySelectorAll('p')].map((p) => p.textContent ?? '');
}

/**
 * Run both extractors and keep whichever yields more prose. Readability
 * sometimes locks onto newsletter/footer chrome on list-style pages (seen on
 * CNBC) while still clearing its length threshold, so "Readability if
 * non-empty" would wrongly suppress a better heuristic result.
 */
export function extractFromHtml(html: string, maxChars: number): string {
  const readable = assembleExcerpt(readabilityParagraphs(html), maxChars);
  const doc = new DOMParser().parseFromString(html, 'text/html');
  for (const n of doc.querySelectorAll(STRIP_SELECTOR)) n.remove();
  const heuristic = assembleExcerpt(paragraphsOf(doc), maxChars);
  return readable.length >= heuristic.length ? readable : heuristic;
}

chrome.runtime.onMessage.addListener((message: unknown, _sender, sendResponse) => {
  // This context receives ALL runtime broadcasts (panel↔background traffic
  // included) — respond only to messages addressed to the offscreen target.
  if (!isExtractMessage(message)) return false;
  try {
    sendResponse({ ok: true, text: extractFromHtml(message.html, message.maxChars) });
  } catch {
    sendResponse({ ok: false, text: '' });
  }
  return false; // responded synchronously
});
