import { z } from 'zod';
import type { Article, Result, StoryCluster } from '../shared/contracts';
import { storePageText } from './extract/index';
import { canonicalizeUrl } from './feeds/canonical';
import { groupsToClusters } from './feeds/cluster';
import { stableHash } from './hash';
import { appError, err, ok } from './result';

/**
 * "Summarize this page": reads the active tab once, on request. Uses activeTab,
 * which Chrome grants for one tab when the reader clicks the toolbar icon and
 * withdraws when that tab moves to another site.
 */

const MAX_HTML = 1_500_000;
const MIN_TEXT = 200;
const NO_ACCESS =
  'SignalX cannot read this page yet. Click the SignalX icon in the Chrome toolbar while the article is open, then try again.';
const NOT_AN_ARTICLE = 'No article text was found on this page. Open a single article and try again.';

const pageSchema = z.object({
  url: z.string().regex(/^https?:\/\//i),
  title: z.string(),
  site: z.string(),
  published: z.string(),
  html: z.string(),
});
type Page = z.infer<typeof pageSchema>;

/** Runs inside the page, so it cannot reference anything outside itself. */
function readDocument(maxHtml: number): Page {
  const meta = (key: string): string =>
    document.querySelector<HTMLMetaElement>(`meta[property="${key}"], meta[name="${key}"]`)?.content ?? '';
  return {
    url: location.href,
    title: meta('og:title') || document.title,
    site: meta('og:site_name') || location.hostname.replace(/^www\./, ''),
    published: meta('article:published_time'),
    html: document.documentElement.outerHTML.slice(0, maxHtml),
  };
}

async function readActiveTab(): Promise<Page | null> {
  try {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    if (tab?.id === undefined) return null;
    const [frame] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: readDocument, args: [MAX_HTML] });
    const parsed = pageSchema.safeParse(frame?.result);
    return parsed.success ? parsed.data : null;
  } catch {
    return null; // no permission, or a page extensions may never read
  }
}

export async function readPage(): Promise<Result<StoryCluster>> {
  const page = await readActiveTab();
  if (!page) return err(appError('INTERNAL', NO_ACCESS));

  const published = Date.parse(page.published);
  const publishedAt = new Date(Number.isNaN(published) ? Date.now() : published).toISOString();
  const id = stableHash(canonicalizeUrl(page.url));
  const text = await storePageText(id, page.html);
  if (text.length < MIN_TEXT) return err(appError('INTERNAL', NOT_AN_ARTICLE));

  const article: Article = {
    id,
    title: page.title.trim().slice(0, 300) || page.site,
    url: page.url,
    sourceId: 'page',
    sourceName: page.site.trim().slice(0, 80) || 'This page',
    publishedAt,
  };
  const [cluster] = groupsToClusters([[{ article, ts: Date.parse(publishedAt) }]]);
  return cluster ? ok(cluster) : err(appError('INTERNAL', NOT_AN_ARTICLE));
}
