import type { ResearchSource } from '../../shared/contracts';

/** Puts [n] markers into researched text at the places a provider says a source supports. */

export interface CitationSpot {
  /** Character range in the text; the marker goes at `end`. */
  readonly start: number;
  readonly end: number;
  readonly url: string;
}

/** OpenAI writes its own "([site](url))" inside the range; the marker replaces it. */
const INLINE_LINK = /\s*\(?\[[^\]]*\]\([^)]*\)\)?/;

export function insertCitations(
  text: string,
  spots: readonly CitationSpot[],
  sources: readonly ResearchSource[],
): string {
  const numbered = spots
    .map((s) => ({ ...s, n: sources.findIndex((x) => x.url === s.url) + 1 }))
    .filter((s) => s.end > 0 && s.end <= text.length && s.start <= s.end);
  // Back to front, so earlier offsets stay valid. Same place: lowest number first.
  const ends = [...new Set(numbered.map((s) => s.end))].sort((a, b) => b - a);
  let out = text;
  for (const end of ends) {
    const here = numbered.filter((s) => s.end === end);
    const marker = [...new Set(here.map((s) => s.n))].filter((n) => n > 0).sort((a, b) => a - b).map((n) => `[${n}]`).join('');
    const start = Math.max(...here.map((s) => s.start));
    const linked = INLINE_LINK.test(out.slice(start, end));
    const head = linked ? out.slice(0, start).trimEnd() : out.slice(0, end);
    // A cited block can end in a space, which belongs after the marker.
    const space = head.slice(head.trimEnd().length);
    out = marker ? `${head.trimEnd()} ${marker}${space}${out.slice(end)}` : `${head}${out.slice(end)}`;
  }
  return out;
}

/** Gemini counts UTF-8 bytes; everything else here counts characters. */
export function charOffset(text: string, byteOffset: number): number {
  return new TextDecoder().decode(new TextEncoder().encode(text).slice(0, byteOffset)).length;
}
