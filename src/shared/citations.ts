/**
 * Citation markers in AI text. The model ends statements with article numbers
 * like [2] or [1, 3]; the background drops numbers that match no article, and
 * the panel turns the rest into links.
 */

// Two digits at most, so a bracketed year in a quote is left alone.
// One match covers a whole run such as [1][2, 3].
const MARKER = /(?:\s*\[\d{1,2}(?:\s*,\s*\d{1,2})*\])+/g;

const numbersIn = (run: string): readonly number[] => (run.match(/\d+/g) ?? []).map(Number);

/** Keep only markers that point at a real article, one number per bracket, no repeats. */
export function cleanCitations(text: string, sourceCount: number): string {
  return text.replace(MARKER, (run) => {
    const valid = [...new Set(numbersIn(run))].filter((n) => n >= 1 && n <= sourceCount);
    return valid.length > 0 ? ` ${valid.map((n) => `[${n}]`).join('')}` : '';
  }).trim();
}

export function stripCitations(text: string): string {
  return text.replace(MARKER, '').trim();
}

export type TextPart = { readonly text: string } | { readonly cite: number };

/** Split text into prose and citation numbers, in order. */
export function splitCitations(text: string): readonly TextPart[] {
  const parts: TextPart[] = [];
  let last = 0;
  for (const m of text.matchAll(MARKER)) {
    if (m.index > last) parts.push({ text: text.slice(last, m.index) });
    for (const n of numbersIn(m[0])) parts.push({ cite: n });
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}
