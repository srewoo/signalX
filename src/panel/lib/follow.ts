import { MAX_FOLLOWED_TOPICS, type Preferences } from '../../shared/contracts';
import { send } from './messaging';

/** Followed-topics helpers (Preferences.followedTopics). */

export const FOLLOW_CAP_MESSAGE =
  `You already follow ${MAX_FOLLOWED_TOPICS} topics, the most SignalX can check. Remove one in Settings first.`;

export type FollowResult =
  | { readonly ok: true; readonly followed: boolean }
  | { readonly ok: false; readonly message: string };

export function isFollowed(prefs: Preferences, topic: string): boolean {
  const t = topic.trim().toLowerCase();
  return prefs.followedTopics.some((f) => f.toLowerCase() === t);
}

/**
 * Follow or unfollow a topic. Works from freshly read prefs, because topics may
 * have changed elsewhere since the caller rendered.
 */
export async function toggleFollow(topic: string): Promise<FollowResult> {
  const t = topic.trim();
  const current = await send({ type: 'settings/getPrefs' });
  if (!current.ok) return { ok: false, message: current.error.message };
  const prefs = current.value;
  const followed = isFollowed(prefs, t);
  if (!followed && prefs.followedTopics.length >= MAX_FOLLOWED_TOPICS) {
    return { ok: false, message: FOLLOW_CAP_MESSAGE };
  }
  const followedTopics = followed
    ? prefs.followedTopics.filter((f) => f.toLowerCase() !== t.toLowerCase())
    : [...prefs.followedTopics, t];
  const res = await send({ type: 'settings/patchPrefs', patch: { followedTopics } });
  return res.ok ? { ok: true, followed: !followed } : { ok: false, message: res.error.message };
}
