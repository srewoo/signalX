import { z } from 'zod';
import { outletCount, outletUnit } from '../shared/coverage';
import type { Article, StoryCluster } from '../shared/contracts';
import { search } from './feeds/index';
import { stableHash } from './hash';
import { log } from './logger';
import { notify } from './notify';
import { local, readRaw, withSerializedWrite, writeRaw } from './storage/area';
import { getPrefs } from './storage/settings';

/**
 * Followed-topics digest: a 6-hourly alarm searches each followed topic and
 * raises one notification naming the biggest new stories. Opt-in
 * (Preferences.digestEnabled, default off).
 */

export const DIGEST_ALARM = 'signalx-digest';
const PERIOD_MINUTES = 360; // 6h
const STATE_KEY = '__signalx_digest_v2';
const SEEN_MAX = 6000;
const HEADLINES_SHOWN = 3;
/** A single-outlet item is too often noise to interrupt someone for. */
export const DIGEST_MIN_OUTLETS = 2;

const stateSchema = z.object({
  /** Article keys from every story already considered. */
  seen: z.array(z.string()),
  /** Topics that have had a first, silent pass. */
  topics: z.array(z.string()),
});
type DigestState = z.infer<typeof stateSchema>;

async function readState(): Promise<DigestState> {
  const parsed = stateSchema.safeParse(await readRaw(local(), STATE_KEY));
  return parsed.success ? parsed.data : { seen: [], topics: [] };
}

/** Create/clear the alarm to match the digest preference. Safe to call often. */
export async function syncDigestAlarm(): Promise<void> {
  try {
    const prefs = await getPrefs();
    if (prefs.digestEnabled && prefs.followedTopics.length > 0) {
      await chrome.alarms.create(DIGEST_ALARM, { periodInMinutes: PERIOD_MINUTES, delayInMinutes: 1 });
    } else {
      await chrome.alarms.clear(DIGEST_ALARM);
    }
  } catch (e) {
    log.warn('digest alarm sync failed', { reason: e instanceof Error ? e.name : 'unknown' });
  }
}

/** Google News can hand out a new link for the same article, so the title counts too. */
function keysOf(a: Article): readonly string[] {
  return [a.id, `t:${stableHash(a.title.trim().toLowerCase())}`];
}

/**
 * Stories none of whose articles were seen before. Story ids are no use here:
 * they change every time another outlet picks the story up, which would announce
 * the same story again and again. Adds everything it looks at to `seen`.
 */
export function takeNewStories(clusters: readonly StoryCluster[], seen: Set<string>): readonly StoryCluster[] {
  return clusters.filter((c) => {
    if (outletCount(c) < DIGEST_MIN_OUTLETS) return false; // stays unseen, so it can qualify later
    const keys = c.articles.flatMap(keysOf);
    const isNew = !keys.some((k) => seen.has(k));
    for (const k of keys) {
      seen.delete(k); // move to the end, away from eviction
      seen.add(k);
    }
    return isNew;
  });
}

/** "3 new stories you follow" and the headlines most outlets are on. */
export function digestText(stories: readonly StoryCluster[]): { readonly title: string; readonly message: string } {
  const top = [...stories].sort((a, b) => outletCount(b) - outletCount(a)).slice(0, HEADLINES_SHOWN);
  const lines = top.map((c) => `${c.headline} (${outletCount(c)} ${outletUnit(outletCount(c))})`);
  const more = stories.length - top.length;
  return {
    title: stories.length === 1 ? 'New story in a topic you follow' : `${stories.length} new stories in topics you follow`,
    message: [...lines, ...(more > 0 ? [`and ${more} more`] : [])].join('\n'),
  };
}

/** Run one digest pass: search followed topics, notify on new stories. */
export async function runDigest(): Promise<void> {
  const prefs = await getPrefs();
  if (!prefs.digestEnabled || prefs.followedTopics.length === 0) return;

  const fresh: StoryCluster[] = [];
  await withSerializedWrite(STATE_KEY, async () => {
    const state = await readState();
    const seen = new Set(state.seen);
    const known = new Set(state.topics);
    const topics: string[] = [];
    for (const topic of prefs.followedTopics) {
      const key = topic.toLowerCase();
      const res = await search(topic, prefs.country);
      if (!res.ok) {
        if (known.has(key)) topics.push(key);
        continue;
      }
      const found = takeNewStories(res.value.clusters, seen);
      // A topic's first pass is silent: everything looks new, and announcing 20
      // stories at once teaches people to switch the digest off.
      if (known.has(key)) fresh.push(...found);
      topics.push(key);
    }
    await writeRaw(local(), STATE_KEY, { seen: [...seen].slice(-SEEN_MAX), topics });
  });
  if (fresh.length === 0) return;

  const { title, message } = digestText(fresh);
  notify(DIGEST_ALARM, title, message);
}
