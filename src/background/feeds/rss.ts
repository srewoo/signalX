import type { Article } from '../../shared/contracts';
import { stableHash } from '../hash';
import { log } from '../logger';
import { canonicalizeUrl, isGoogleNewsRedirect, unwrapGoogleNewsLink } from './canonical';

/**
 * Defensive RSS/Atom parsing WITHOUT DOMParser (unavailable in MV3 service
 * workers). Extracts items via regex, validates every field, and skips any
 * malformed entry rather than throwing.
 */

const FETCH_TIMEOUT_MS = 8000;
const MAX_ITEMS_PER_FEED = 40;

export interface RawFeedItem {
  readonly article: Article;
}

const ITEM_RE = /<(item|entry)\b[^>]*>([\s\S]*?)<\/\1>/gi;

/** Reuters/CNN proxied via Google News wrap the real source in the title suffix. */
function tagContent(block: string, tag: string): string | null {
  const re = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, 'i');
  const m = re.exec(block);
  return m && m[1] !== undefined ? m[1] : null;
}

const LINK_TAG_RE = /<link\b[^>]*?(?:\/>|>[\s\S]*?<\/link>)/gi;

/**
 * The article URL. Atom entries commonly carry several <link> elements
 * (rel="alternate", "self", "edit", "replies", enclosures); only rel="alternate"
 * (or a link with no rel) is the article — picking the first href blindly can
 * return a self/edit/enclosure URL. RSS uses a single <link>text</link> form.
 */
function extractLink(block: string): string | null {
  LINK_TAG_RE.lastIndex = 0;
  let fallback: string | null = null;
  let tag: RegExpExecArray | null;
  while ((tag = LINK_TAG_RE.exec(block)) !== null) {
    const el = tag[0];
    const href = /\bhref=["']([^"']+)["']/i.exec(el)?.[1];
    if (!href) {
      // RSS <link>https://…</link> text form — remember as a fallback.
      if (fallback === null) {
        const text = tagContent(el, 'link');
        if (text) fallback = text.trim();
      }
      continue;
    }
    const rel = /\brel=["']([^"']+)["']/i.exec(el)?.[1]?.toLowerCase();
    if (!rel || rel === 'alternate') return href; // the article link
    // rel="self"/"edit"/"replies"/enclosure/… — not the article; keep looking.
  }
  return fallback;
}

function decodeNumeric(code: string, radix: number): string {
  const cp = parseInt(code, radix);
  // Guard against NaN and out-of-range code points (RangeError) before
  // String.fromCodePoint, which supports astral-plane chars (> 0xFFFF).
  if (!Number.isFinite(cp) || cp < 0 || cp > 0x10ffff) return '';
  try {
    return String.fromCodePoint(cp);
  } catch {
    return '';
  }
}

function decodeEntities(input: string): string {
  return (
    input
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#0?39;|&apos;/g, "'")
      .replace(/&#x([0-9a-fA-F]+);/g, (_m, code: string) => decodeNumeric(code, 16))
      .replace(/&#(\d+);/g, (_m, code: string) => decodeNumeric(code, 10))
      // Decode &amp; LAST so a double-encoded entity (&amp;lt;) resolves to the
      // literal "&lt;" rather than being collapsed into "<" on this pass.
      .replace(/&amp;/g, '&')
      .replace(/\s+/g, ' ')
      .trim()
  );
}

function parseDate(raw: string | null): string | null {
  if (!raw) return null;
  const cleaned = decodeEntities(raw);
  const t = Date.parse(cleaned);
  if (Number.isNaN(t)) return null;
  return new Date(t).toISOString();
}

/**
 * Parse one feed body into Articles. `sourceId`/`sourceName` are the registry
 * defaults; Google-News-proxied items override the display name from the
 * trailing " - Publisher" convention in the title.
 */
export function parseFeed(
  xml: string,
  sourceId: string,
  sourceName: string,
): readonly Article[] {
  const out: Article[] = [];
  let match: RegExpExecArray | null;
  ITEM_RE.lastIndex = 0;
  while ((match = ITEM_RE.exec(xml)) !== null && out.length < MAX_ITEMS_PER_FEED) {
    const block = match[2];
    if (!block) continue;
    const rawTitle = tagContent(block, 'title');
    const rawLink = extractLink(block);
    if (!rawTitle || !rawLink) continue;

    let title = decodeEntities(rawTitle);
    let url = decodeEntities(rawLink);
    if (!title || !/^https?:\/\//i.test(url)) continue;

    // Snippet source, in preference order: RSS <description>, Atom <summary>,
    // then the full-content variants (RSS <content:encoded>, Atom <content>) for
    // feeds that ship only full content and no short description.
    const rawDesc =
      tagContent(block, 'description') ??
      tagContent(block, 'summary') ??
      tagContent(block, 'content:encoded') ??
      tagContent(block, 'content');
    // Google News links are redirects; swap in the real publisher URL when the
    // description anchor exposes one (best-effort — see canonical.ts).
    const viaGoogleNews = isGoogleNewsRedirect(url);
    if (viaGoogleNews) {
      const real = unwrapGoogleNewsLink(rawDesc);
      if (real) url = real;
    }

    // The trailing " - Publisher" convention is a Google News artifact. Only
    // peel it for GN-proxied items; otherwise a real headline like
    // "India - Pakistan talks resume" would be mis-split into title/source.
    let displayName = sourceName;
    if (viaGoogleNews) {
      const dashIdx = title.lastIndexOf(' - ');
      if (dashIdx > 0 && title.length - dashIdx < 60) {
        displayName = title.slice(dashIdx + 3).trim() || sourceName;
        title = title.slice(0, dashIdx).trim();
      }
    }

    const publishedAt =
      parseDate(tagContent(block, 'pubDate')) ??
      parseDate(tagContent(block, 'published')) ??
      parseDate(tagContent(block, 'updated')) ??
      parseDate(tagContent(block, 'dc:date')) ?? // RDF/RSS 1.0 (e.g. DW)
      new Date().toISOString();

    const snippet = rawDesc ? decodeEntities(rawDesc).slice(0, 280) : '';

    out.push({
      // Hash the canonical form so tracking-param variants dedup to one id.
      id: stableHash(canonicalizeUrl(url)),
      title,
      url,
      sourceId,
      sourceName: displayName,
      publishedAt,
      ...(snippet ? { snippet } : {}),
    });
  }
  return out;
}

export interface FetchFeedResult {
  readonly articles: readonly Article[];
  readonly failed: boolean;
}

/** Fetch and parse a single feed. Never throws; returns failed:true on error. */
export async function fetchFeed(
  url: string,
  sourceId: string,
  sourceName: string,
): Promise<FetchFeedResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml' },
    });
    if (!res.ok) {
      log.warn('feed http error', { sourceId, status: res.status });
      return { articles: [], failed: true };
    }
    const xml = await res.text();
    return { articles: parseFeed(xml, sourceId, sourceName), failed: false };
  } catch (e) {
    log.warn('feed fetch failed', { sourceId, reason: e instanceof Error ? e.name : 'unknown' });
    return { articles: [], failed: true };
  } finally {
    clearTimeout(timer);
  }
}
