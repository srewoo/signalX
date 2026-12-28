import { BRIEFING_PENDING_KEY, type Briefing, type CountryCode, type Result, type StoryCluster } from '../shared/contracts';
import { outletCount } from '../shared/coverage';
import { getFeed, search } from './feeds/index';
import { rankClusters } from './feeds/cluster';
import { log } from './logger';
import { notify } from './notify';
import { ok } from './result';
import { readRaw, removeKey, session, writeRaw } from './storage/area';
import { getPrefs } from './storage/settings';

/**
 * Daily briefing: the day's most-covered stories plus the biggest one in each
 * followed topic. Works without AI; the panel adds a written brief when AI is
 * set up. The notification is opt-in (Preferences.briefingEnabled).
 */

export const BRIEFING_ALARM = 'signalx-briefing';
const DAY_MINUTES = 24 * 60;
const DAY_MS = DAY_MINUTES * 60_000;
const STORY_COUNT = 5;
const TOPIC_COUNT = 5;

/** Most-covered first; single-outlet stories only fill gaps. */
function mainStories(clusters: readonly StoryCluster[], count: number): readonly StoryCluster[] {
  const ranked = rankClusters(clusters);
  const shared = ranked.filter((c) => outletCount(c) > 1);
  return [...shared, ...ranked.filter((c) => outletCount(c) === 1)].slice(0, count);
}

function overlaps(a: StoryCluster, b: StoryCluster): boolean {
  const titles = new Set(a.articles.map((x) => x.title.trim().toLowerCase()));
  return b.articles.some((x) => titles.has(x.title.trim().toLowerCase()));
}

export async function getBriefing(country: CountryCode): Promise<Result<Briefing>> {
  const [feed, prefs] = await Promise.all([getFeed(country, 'top'), getPrefs()]);
  if (!feed.ok) return feed;
  const today = feed.value.clusters.filter((c) => Date.now() - Date.parse(c.newestAt) < DAY_MS);
  const stories = mainStories(today.length > 0 ? today : feed.value.clusters, STORY_COUNT);

  const followed = prefs.followedTopics.slice(0, TOPIC_COUNT);
  const found = await Promise.all(followed.map((topic) => search(topic, country)));
  const topics: { topic: string; story: StoryCluster }[] = [];
  found.forEach((res, i) => {
    const topic = followed[i];
    if (!res.ok || topic === undefined) return; // one failed topic must not lose the briefing
    const shown = [...stories, ...topics.map((t) => t.story)];
    const story = mainStories(res.value.clusters, STORY_COUNT).find((c) => !shown.some((s) => overlaps(s, c)));
    if (story) topics.push({ topic, story });
  });
  return ok({ stories, topics });
}

/** The next time the clock reads `hour`:00, strictly after `now`. */
export function nextBriefingAt(hour: number, now = new Date()): number {
  const at = new Date(now);
  at.setHours(hour, 0, 0, 0);
  if (at.getTime() <= now.getTime()) at.setDate(at.getDate() + 1);
  return at.getTime();
}

export async function syncBriefingAlarm(): Promise<void> {
  try {
    const prefs = await getPrefs();
    if (prefs.briefingEnabled) {
      await chrome.alarms.create(BRIEFING_ALARM, { when: nextBriefingAt(prefs.briefingHour), periodInMinutes: DAY_MINUTES });
    } else {
      await chrome.alarms.clear(BRIEFING_ALARM);
    }
  } catch (e) {
    log.warn('briefing alarm sync failed', { reason: e instanceof Error ? e.name : 'unknown' });
  }
}

export async function runBriefing(): Promise<void> {
  const prefs = await getPrefs();
  if (!prefs.briefingEnabled) return;
  // Re-arm from the clock each day, so a daylight-saving change cannot shift it.
  await syncBriefingAlarm();
  const res = await getBriefing(prefs.country);
  if (!res.ok || res.value.stories.length === 0) return;
  const { stories, topics } = res.value;
  const total = stories.length + topics.length;
  const headlines = stories.slice(0, 3).map((c) => c.headline).join('\n');
  notify(BRIEFING_ALARM, `Today's briefing: ${total} ${total === 1 ? 'story' : 'stories'}`, headlines);
}

/** Remember that the panel should show the briefing when it opens. */
export async function setBriefingPending(): Promise<void> {
  await writeRaw(session(), BRIEFING_PENDING_KEY, true);
}

export async function takeBriefingPending(): Promise<boolean> {
  const pending = (await readRaw(session(), BRIEFING_PENDING_KEY)) === true;
  if (pending) await removeKey(session(), BRIEFING_PENDING_KEY);
  return pending;
}
