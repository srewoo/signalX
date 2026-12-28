import { z } from 'zod';
import type { StoryCluster } from '../../shared/contracts';
import { isGoogleNewsRedirect } from '../feeds/canonical';
import { log } from '../logger';
import { readRaw, session, withSerializedWrite, writeRaw } from '../storage/area';

/**
 * Full-text article extraction pipeline ("deep summaries"). Gated on the
 * OPTIONAL all-https host permission the user grants in Settings. Fetches
 * article HTML here (network lives in the worker), parses it in the offscreen
 * document (the only context with DOMParser), and caches excerpts in
 * storage.session. Every failure degrades to '' — the summary pipeline then
 * falls back to RSS snippets, which is the pre-feature behaviour.
 */

const OFFSCREEN_URL = 'src/offscreen/offscreen.html';
const OFFSCREEN_TARGET = 'signalx-offscreen';
const FETCH_TIMEOUT_MS = 8_000;
const MAX_HTML_BYTES = 1_500_000;
const PER_ARTICLE_CHARS = 2_200;
/** A page the reader asked about is the only input, so it gets far more room. */
const PAGE_CHARS = 12_000;
const MAX_ARTICLES_PER_CLUSTER = 4;
const CACHE_KEY = '__signalx_extracts_v1';
const CACHE_MAX_ENTRIES = 60;

/** True when the user has granted the optional deep-fetch host permission. */
export async function hasDeepFetchPermission(): Promise<boolean> {
  try {
    return await chrome.permissions.contains({ origins: ['https://*/*'] });
  } catch {
    return false;
  }
}

let offscreenReady = false;

async function ensureOffscreen(): Promise<boolean> {
  if (offscreenReady) return true;
  try {
    await chrome.offscreen.createDocument({
      url: OFFSCREEN_URL,
      reasons: [chrome.offscreen.Reason.DOM_PARSER],
      justification: 'Parse fetched article HTML into plain text for AI summaries.',
    });
    offscreenReady = true;
  } catch (e) {
    // "Only a single offscreen document" = already created (e.g. before an SW
    // restart reset the flag) — that's a success.
    offscreenReady = e instanceof Error && /single offscreen/i.test(e.message);
    if (!offscreenReady) {
      log.warn('offscreen create failed', { reason: e instanceof Error ? e.name : 'unknown' });
    }
  }
  return offscreenReady;
}

const extractResponseSchema = z.object({ ok: z.boolean(), text: z.string() });

async function extractViaOffscreen(html: string, maxChars: number): Promise<string> {
  if (!(await ensureOffscreen())) return '';
  try {
    const raw: unknown = await chrome.runtime.sendMessage({
      target: OFFSCREEN_TARGET,
      type: 'extract',
      html,
      maxChars,
    });
    const parsed = extractResponseSchema.safeParse(raw);
    return parsed.success && parsed.data.ok ? parsed.data.text : '';
  } catch {
    return '';
  }
}

async function fetchHtml(url: string): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'text/html,application/xhtml+xml' },
    });
    if (!res.ok) return '';
    const text = await res.text();
    return text.slice(0, MAX_HTML_BYTES);
  } catch {
    return '';
  } finally {
    clearTimeout(timer);
  }
}

// ── Session cache: one bounded map, keyed by article id ──

const cacheSchema = z.record(z.string(), z.object({ text: z.string() }));

async function readCache(): Promise<Record<string, { text: string }>> {
  const raw = await readRaw(session(), CACHE_KEY);
  const parsed = cacheSchema.safeParse(raw);
  return parsed.success ? parsed.data : {};
}

async function writeCacheEntry(articleId: string, text: string): Promise<void> {
  try {
    await withSerializedWrite(CACHE_KEY, async () => {
      const map = await readCache();
      delete map[articleId];
      map[articleId] = { text };
      const keys = Object.keys(map);
      if (keys.length > CACHE_MAX_ENTRIES) {
        for (const k of keys.slice(0, keys.length - CACHE_MAX_ENTRIES)) delete map[k];
      }
      await writeRaw(session(), CACHE_KEY, map);
    });
  } catch {
    /* best-effort cache */
  }
}

async function articleText(articleId: string, url: string): Promise<string> {
  const cached = (await readCache())[articleId];
  if (cached !== undefined) return cached.text;
  const html = await fetchHtml(url);
  const text = html ? await extractViaOffscreen(html, PER_ARTICLE_CHARS) : '';
  // Cache failures too ('' entries) so a dead URL isn't re-fetched per regenerate.
  await writeCacheEntry(articleId, text);
  return text;
}

/** Extract a page's text and keep it for the summary that follows. */
export async function storePageText(articleId: string, html: string): Promise<string> {
  const text = await extractViaOffscreen(html, PAGE_CHARS);
  if (text) await writeCacheEntry(articleId, text);
  return text;
}

/**
 * One article per outlet, newest first. Google News links are redirect pages
 * with no article text, so outlets reached directly go first.
 */
function pickArticles(cluster: StoryCluster): StoryCluster['articles'] {
  const outlets = new Set<string>();
  return cluster.articles
    .filter((a) => !isGoogleNewsRedirect(a.url))
    .filter((a) => {
      const name = a.sourceName.trim().toLowerCase();
      if (outlets.has(name) || outlets.size >= MAX_ARTICLES_PER_CLUSTER) return false;
      outlets.add(name);
      return true;
    });
}

/**
 * Body excerpts for a cluster, keyed by article id. Without the deep fetch
 * permission only text already on hand (a page the reader opened) is used, and
 * callers fall back to snippets for the rest.
 */
export async function fetchClusterBodies(cluster: StoryCluster): Promise<ReadonlyMap<string, string>> {
  const picks = pickArticles(cluster);
  const canFetch = await hasDeepFetchPermission();
  const cached = canFetch ? {} : await readCache();
  const texts = await Promise.all(
    picks.map(async (a) => (canFetch ? articleText(a.id, a.url) : (cached[a.id]?.text ?? ''))),
  );
  const out = new Map<string, string>();
  picks.forEach((a, i) => {
    const text = texts[i];
    if (text) out.set(a.id, text);
  });
  return out;
}
