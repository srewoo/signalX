import type { Preferences } from '../../shared/contracts';
import { send } from './messaging';

/** Followed-topics helpers (Preferences.followedTopics, cap 10). */

export const MAX_FOLLOWED = 10;

export function isFollowed(prefs: Preferences, topic: string): boolean {
  const t = topic.trim().toLowerCase();
  return prefs.followedTopics.some((f) => f.toLowerCase() === t);
}

/**
 * Toggle follow state for a topic and persist. Returns the updated prefs, or
 * the input prefs unchanged when at the cap or persistence failed. The toggle
 * is computed from FRESHLY read prefs — the caller's copy may be stale (e.g.
 * topics added in Personalize since this view rendered).
 */
export async function toggleFollow(stale: Preferences, topic: string): Promise<Preferences> {
  const t = topic.trim();
  if (!t) return stale;
  const fresh = await send({ type: 'settings/getPrefs' });
  const prefs = fresh.ok ? fresh.value : stale;
  let next: readonly string[];
  if (isFollowed(prefs, t)) {
    next = prefs.followedTopics.filter((f) => f.toLowerCase() !== t.toLowerCase());
  } else {
    if (prefs.followedTopics.length >= MAX_FOLLOWED) return prefs;
    next = [...prefs.followedTopics, t];
  }
  const res = await send({ type: 'settings/patchPrefs', patch: { followedTopics: next } });
  return res.ok ? res.value : prefs;
}
