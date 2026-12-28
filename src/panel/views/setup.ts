/**
 * Setup step: free-text interests → recommended feeds, followed topics and a
 * summary profile (AI-picked when a provider is configured, keyword-matched
 * otherwise). Nothing is applied until the user reviews and presses Add these.
 * Feeds come only from the curated catalogue; each still needs the user's
 * per-site permission and is fetch-validated before it is added.
 */

import { el, render, setText } from '../lib/dom';
import { backbar } from '../components/chrome';
import { send } from '../lib/messaging';
import { navigate } from '../router';
import { PROFILE_OPTIONS } from '../lib/catalog';
import { recommendedFeed } from '../../shared/recommendedFeeds';
import { MAX_FOLLOWED_TOPICS, type ProfileId, type SetupPlan } from '../../shared/contracts';

type RecommendedFeed = NonNullable<ReturnType<typeof recommendedFeed>>;

export function renderSetup(root: HTMLElement): void {
  const content = el('div', { class: 'content' });
  render(root, backbar('Feed', () => navigate({ view: 'feed' }), { title: 'Choose topics' }), content);
  askStep(content);
}

function statusLine(): HTMLElement {
  return el('div', { class: 'hint', 'aria-live': 'polite', style: 'margin-top:8px;' }, []);
}

function askStep(content: HTMLElement): void {
  const input = el('textarea', { class: 'input', 'aria-label': 'What do you want to follow? Separate topics with commas.' });
  input.placeholder = 'AI research, Indian stock markets, space';
  input.rows = 3;
  input.maxLength = 500;
  const status = statusLine();

  const onSubmit = async (): Promise<void> => {
    const interests = input.value.trim();
    if (interests.length < 2) {
      setText(status, 'Enter at least one topic, separated by commas.');
      input.focus();
      return;
    }
    go.disabled = true;
    setText(status, 'Finding sources…');
    const res = await send({ type: 'setup/recommend', interests });
    if (!res.ok) {
      go.disabled = false;
      setText(status, res.error.message);
      return;
    }
    reviewStep(content, res.value);
  };
  const go = el('button', { class: 'act-btn primary', onClick: () => void onSubmit() }, ['Suggest sources']);

  render(
    content,
    el('div', { class: 'field' }, [
      el('label', {}, ['What do you want to follow?']),
      el('div', { class: 'hint' }, ['Separate topics with commas. You review the suggestions before anything is added.']),
      input,
      el('div', { class: 'actions-row' }, [go]),
      status,
    ]),
  );
  input.focus();
}

function checkbox(label: string): { row: HTMLElement; box: HTMLInputElement } {
  const box = el('input', { type: 'checkbox' });
  box.checked = true;
  return { box, row: el('label', { class: 'check-row' }, [box, label]) };
}

function reviewStep(content: HTMLElement, plan: SetupPlan): void {
  const feeds = plan.feedIds.flatMap((id) => {
    const f = recommendedFeed(id);
    return f ? [{ feed: f, ...checkbox(f.name) }] : [];
  });
  const topics = plan.followedTopics.map((t) => ({ topic: t, ...checkbox(t) }));
  const profile = el('select', { class: 'select', 'aria-label': 'Summary profile' },
    PROFILE_OPTIONS.map((p) => el('option', { value: p.id }, [p.label])));
  profile.value = plan.summaryProfile;
  const status = statusLine();

  const apply = el('button', { class: 'act-btn primary', onClick: () => void applyPlan(
    feeds.filter((f) => f.box.checked).map((f) => f.feed),
    topics.filter((t) => t.box.checked).map((t) => t.topic),
    profile.value as ProfileId | 'auto',
    status,
  ) }, ['Add these']);

  render(
    content,
    el('p', { class: 'hint' }, [plan.usedAi
      ? 'Picked by your AI model. Untick anything you do not want.'
      : 'Matched by keywords. Untick anything you do not want.']),
    el('h2', { class: 'section-h' }, ['Sources']),
    ...(feeds.length > 0 ? feeds.map((f) => f.row) : [el('p', { class: 'hint' }, ["No extra sources matched. Your country's built-in feeds still apply."])]),
    el('h2', { class: 'section-h' }, ['Topics to follow']),
    ...(topics.length > 0 ? topics.map((t) => t.row) : [el('p', { class: 'hint' }, ['No topics suggested. You can follow any search later.'])]),
    el('div', { class: 'field', style: 'margin-top:24px;' }, [el('label', {}, ['Summary profile']), profile]),
    el('div', { class: 'actions-row' }, [
      el('button', { class: 'act-btn', onClick: () => askStep(content) }, ['Start over']),
      apply,
    ]),
    status,
  );
}

async function applyPlan(
  chosen: readonly RecommendedFeed[],
  topics: readonly string[],
  summaryProfile: ProfileId | 'auto',
  status: HTMLElement,
): Promise<void> {
  // Permission must be requested first, inside the click gesture.
  if (chosen.length > 0) {
    const origins = [...new Set(chosen.map((f) => `${new URL(f.url).origin}/*`))];
    const granted = await chrome.permissions.request({ origins }).catch(() => false);
    if (!granted) {
      setText(status, 'Chrome was not given permission to read those sites, so nothing was added. Untick the sources to continue without them.');
      return;
    }
  }
  setText(status, 'Adding sources…');
  const failed: string[] = [];
  let dropped: readonly string[] = [];
  for (const f of chosen) {
    const res = await send({ type: 'sources/addCustom', url: f.url, name: f.name });
    // An already-added feed is fine; anything else is reported.
    if (!res.ok && !/already added/i.test(res.error.message)) failed.push(f.name);
  }
  const prefsRes = await send({ type: 'settings/getPrefs' });
  if (prefsRes.ok) {
    const merged = [...prefsRes.value.followedTopics];
    for (const t of topics) {
      if (!merged.some((m) => m.toLowerCase() === t.toLowerCase())) merged.push(t);
    }
    dropped = merged.slice(MAX_FOLLOWED_TOPICS);
    await send({ type: 'settings/patchPrefs', patch: {
      followedTopics: merged.slice(0, MAX_FOLLOWED_TOPICS),
      summaryProfile,
    } });
  }
  if (failed.length > 0 || dropped.length > 0) {
    setText(status, ['Saved.',
      failed.length > 0 ? `Could not add: ${failed.join(', ')}.` : '',
      dropped.length > 0 ? `Not followed, because the limit is ${MAX_FOLLOWED_TOPICS} topics: ${dropped.join(', ')}.` : '',
    ].filter(Boolean).join(' '));
    return;
  }
  navigate({ view: 'feed' });
}
