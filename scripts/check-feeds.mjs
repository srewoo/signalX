/**
 * Feed contract monitor (CI half — the runtime half is feeds/health.ts).
 * Extracts every native feed URL from nativeFeeds.ts, fetches each, and fails
 * when a feed is dead (non-200) or empty (zero <item>/<entry>). Run weekly by
 * .github/workflows/feed-health.yml so registry rot is caught before users
 * notice shrinking feeds.
 */

import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const source = readFileSync(resolve(here, '../src/background/feeds/nativeFeeds.ts'), 'utf8');

// TOI builds URLs from numeric ids — reconstruct those separately.
const TOI_IDS = [...source.matchAll(/^\s*\w+:\s*'(\d{6,})',?\s*$/gm)].map((m) => m[1]);
const urls = new Set([
  ...[...source.matchAll(/https:\/\/[^'"\s]+/g)].map((m) => m[0]),
  ...TOI_IDS.map((id) => `https://timesofindia.indiatimes.com/rssfeeds/${id}.cms`),
]);

// Two header profiles: some CDNs (ESPN) bot-block full browser UAs paired
// with RSS accept headers but serve plain clients; others (Arabian Business)
// 403 plain clients and require a full browser UA. Primary = plain; the retry
// pass uses the browser profile, so only feeds dead under BOTH profiles fail.
const PROFILES = [
  { 'user-agent': 'Mozilla/5.0', accept: '*/*' },
  {
    'user-agent':
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36',
    accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  },
];

async function check(url, profile = 0) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      redirect: 'follow',
      headers: PROFILES[profile],
    });
    if (!res.ok) return { url, ok: false, reason: `HTTP ${res.status}` };
    const body = await res.text();
    const items = (body.match(/<(item|entry)[\s>]/g) ?? []).length;
    if (items === 0) return { url, ok: false, reason: 'no items' };
    return { url, ok: true, items };
  } catch (e) {
    return { url, ok: false, reason: e instanceof Error ? e.name : 'fetch failed' };
  } finally {
    clearTimeout(timer);
  }
}

let results = await Promise.all([...urls].map(check));

// Retry failures with the alternate header profile after a pause; a real
// contract break fails under both profiles.
const flaky = results.filter((r) => !r.ok);
if (flaky.length > 0) {
  await new Promise((r) => setTimeout(r, 5_000));
  const retried = await Promise.all(flaky.map((f) => check(f.url, 1)));
  const byUrl = new Map(retried.map((r) => [r.url, r]));
  results = results.map((r) => byUrl.get(r.url) ?? r);
}

const failed = results.filter((r) => !r.ok);

for (const r of results) {
  console.log(r.ok ? `OK   ${r.items}\t${r.url}` : `FAIL ${r.reason}\t${r.url}`);
}
console.log(`\n${results.length - failed.length}/${results.length} feeds healthy`);

if (failed.length > 0) {
  console.error(`\n${failed.length} feed(s) broken — update nativeFeeds.ts or drop the source.`);
  process.exit(1);
}
