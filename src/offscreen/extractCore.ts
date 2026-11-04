/**
 * Pure, DOM-free helpers for article text extraction. The offscreen document
 * does the DOM walking (DOMParser is unavailable in the MV3 service worker);
 * everything decision-shaped lives here so it is unit-testable in node.
 */

/** Collapse whitespace runs and trim. */
export function cleanText(s: string): string {
  return s.replace(/\s+/g, ' ').trim();
}

// Paragraphs matching these are chrome/boilerplate, not article prose.
const BOILERPLATE_RE = new RegExp(
  [
    'cookie', 'subscribe', 'newsletter', 'sign up', 'sign in', 'log in',
    'advertisement', 'sponsored', 'follow us', 'share this', 'read more',
    'related articles', 'all rights reserved', 'terms of (use|service)',
    'privacy policy', 'download (the|our) app', 'click here',
    'delivered to your inbox', 'products and services',
  ].join('|'),
  'i',
);

const MIN_PARAGRAPH_CHARS = 60;

/**
 * Heuristic: is this paragraph boilerplate rather than article prose?
 * Short fragments and marketing/nav phrases are dropped; long prose that
 * merely mentions a keyword mid-sentence is kept (test against the opening).
 */
export function isBoilerplate(text: string): boolean {
  const t = cleanText(text);
  if (t.length < MIN_PARAGRAPH_CHARS) return true;
  // Probe the head of the paragraph: boilerplate phrases lead; prose buries them.
  return BOILERPLATE_RE.test(t.slice(0, 80));
}

/**
 * Join prose paragraphs into a bounded excerpt. Stops BEFORE exceeding
 * maxChars (whole paragraphs only, no mid-sentence truncation).
 */
export function assembleExcerpt(paragraphs: readonly string[], maxChars: number): string {
  const kept: string[] = [];
  let used = 0;
  for (const p of paragraphs) {
    const t = cleanText(p);
    if (isBoilerplate(t)) continue;
    if (used + t.length + 1 > maxChars) {
      if (kept.length > 0) break;
      // First paragraph alone exceeds the budget: hard-truncate at a word edge.
      const cut = t.slice(0, maxChars);
      const lastSpace = cut.lastIndexOf(' ');
      kept.push(lastSpace > maxChars * 0.6 ? `${cut.slice(0, lastSpace)}…` : cut);
      break;
    }
    kept.push(t);
    used += t.length + 1;
  }
  return kept.join('\n');
}
