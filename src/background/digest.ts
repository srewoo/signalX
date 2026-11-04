import { z } from 'zod';
import { outletCount } from './feeds/cluster';
import { search } from './feeds/index';
import { log } from './logger';
import { local, readRaw, withSerializedWrite, writeRaw } from './storage/area';
import { getPrefs } from './storage/settings';

/**
 * Followed-topics digest: a 6-hourly alarm searches each followed topic and
 * raises ONE low-noise notification when new story clusters appeared since the
 * last run. Opt-in (Preferences.digestEnabled, default off). Clicking the
 * notification opens the side panel on the active tab (best-effort — Chrome
 * only allows it from a user gesture, which a notification click is).
 */

export const DIGEST_ALARM = 'signalx-digest';
const PERIOD_MINUTES = 360; // 6h
const SEEN_KEY = '__signalx_digest_seen_v1';
const SEEN_MAX = 500;
export const DIGEST_MIN_OUTLETS = 2;
const PANEL_PATH = 'src/panel/panel.html';

const seenSchema = z.array(z.string());

async function readSeen(): Promise<readonly string[]> {
  const raw = await readRaw(local(), SEEN_KEY);
  const parsed = seenSchema.safeParse(raw);
  return parsed.success ? parsed.data : [];
}

async function appendSeen(ids: readonly string[]): Promise<void> {
  await withSerializedWrite(SEEN_KEY, async () => {
    const all = [...(await readSeen()), ...ids];
    await writeRaw(local(), SEEN_KEY, all.slice(-SEEN_MAX));
  });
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

/** Run one digest pass: search followed topics, notify on unseen clusters. */
export async function runDigest(): Promise<void> {
  const prefs = await getPrefs();
  if (!prefs.digestEnabled || prefs.followedTopics.length === 0) return;

  const seen = new Set(await readSeen());
  const fresh: string[] = [];
  let topicsWithNews = 0;

  for (const topic of prefs.followedTopics) {
    const res = await search(topic, prefs.country);
    if (!res.ok) continue;
    // Only multi-outlet stories count: a single-source item is too often noise
    // to justify a notification. Single-source clusters stay unseen, so they
    // still notify later if more outlets pick the story up (cluster id changes).
    const unseen = res.value.clusters
      .filter((c) => outletCount(c) >= DIGEST_MIN_OUTLETS)
      .map((c) => c.id)
      .filter((id) => !seen.has(id));
    if (unseen.length > 0) {
      topicsWithNews += 1;
      fresh.push(...unseen);
    }
  }

  // First run baselines silently: everything is "new" only because the seen
  // set is empty, and a 50-story notification would teach users to disable it.
  const isBaseline = seen.size === 0;
  await appendSeen(fresh);
  if (fresh.length === 0 || isBaseline) return;

  try {
    chrome.notifications.create(DIGEST_ALARM, {
      type: 'basic',
      iconUrl: 'icons/icon128.png',
      title: 'SignalX digest',
      message: `${fresh.length} new ${fresh.length === 1 ? 'story' : 'stories'} across ${topicsWithNews} followed ${topicsWithNews === 1 ? 'topic' : 'topics'}.`,
    });
  } catch (e) {
    log.warn('digest notification failed', { reason: e instanceof Error ? e.name : 'unknown' });
  }
}

/** Open the side panel on the active tab — valid inside a notification click. */
export async function openPanelFromNotification(): Promise<void> {
  try {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    if (tab?.id === undefined) return;
    await chrome.sidePanel.setOptions({ tabId: tab.id, path: PANEL_PATH, enabled: true });
    await chrome.sidePanel.open({ tabId: tab.id });
  } catch (e) {
    log.warn('panel open from notification failed', {
      reason: e instanceof Error ? e.name : 'unknown',
    });
  }
}
