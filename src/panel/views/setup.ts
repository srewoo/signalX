/**
 * Setup step: free-text interests → recommended feeds, followed topics and a
 * summary profile (AI-picked when a provider is configured, keyword-matched
 * otherwise). Nothing is applied until the user reviews and clicks Apply.
 * Feeds come only from the curated catalogue; each still needs the user's
 * per-site permission and is fetch-validated before it is added.
 */

import { el, render, setText } from '../lib/dom';
import { backbar } from '../components/chrome';
import { send } from '../lib/messaging';
import { navigate } from '../router';
import { PROFILE_OPTIONS } from '../lib/catalog';
import { recommendedFeed } from '../../shared/recommendedFeeds';
import type { ProfileId, SetupPlan } from '../../shared/contracts';

const MAX_FOLLOWED = 10;

export function renderSetup(root: HTMLElement): void {
  const content = el('div', { class: 'content' });
  const bar = backbar('Back', () => navigate({ view: 'feed' }));
  bar.appendChild(el('div', { class: 'title', style: 'font-size:14px;' }, ['Personalize']));
  render(root, bar, content);
  askStep(content);
}

function askStep(content: HTMLElement): void {
  const input = el('textarea', {
    class: 'input',
    placeholder: 'AI research, Indian stock markets, cybersecurity, space',
    'aria-label': 'What do you want to follow? Separate topics with commas.',
  });
  input.rows = 3;
  input.maxLength = 500;
  const status = el('div', { class: 'hint', 'aria-live': 'polite', style: 'margin-top:6px;' }, []);
  const go = el('button', { class: 'act-btn primary', onClick: () => {
    void (async () => {
      const interests = input.value.trim();
      if (interests.length < 2) {
        setText(status, 'Enter at least one topic, separated by commas.');
        return;
      }
      setText(status, 'Finding sources…');
      const res = await send({ type: 'setup/recommend', interests });
      if (!res.ok) {
        setText(status, res.error.message);
        return;
      }
      reviewStep(content, res.value);
    })();
  } }, ['Recommend']);
  render(
    content,
    el('div', { class: 'field' }, [
      el('label', {}, ['What do you want to follow?']),
      el('div', { class: 'hint', style: 'margin:0 0 6px;' }, ['Enter topics separated by commas.']),
      input,
      // .act-btn is sized by .actions-row (flex:1, vertical-only padding); outside it the label touches the edges.
      el('div', { class: 'actions-row', style: 'margin-top:10px;' }, [go]),
      status,
    ]),
  );
}

function checkbox(label: string, checked = true): { row: HTMLElement; box: HTMLInputElement } {
  const box = el('input', { type: 'checkbox' });
  box.checked = checked;
  return { box, row: el('label', { class: 'pref-row', style: 'justify-content:flex-start; gap:8px;' }, [box, label]) };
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
  const status = el('div', { class: 'hint', 'aria-live': 'polite', style: 'margin-top:6px;' }, []);

  const apply = el('button', { class: 'act-btn primary', onClick: () => {
    void (async () => {
      const chosen = feeds.filter((f) => f.box.checked).map((f) => f.feed);
      // Permission must be requested first, inside the click gesture.
      if (chosen.length > 0) {
        const origins = [...new Set(chosen.map((f) => `${new URL(f.url).origin}/*`))];
        const granted = await chrome.permissions.request({ origins }).catch(() => false);
        if (!granted) {
          setText(status, 'Site permission declined — feeds were not added. Untick them to continue without.');
          return;
        }
      }
      setText(status, 'Adding sources…');
      const failed: string[] = [];
      for (const f of chosen) {
        const res = await send({ type: 'sources/addCustom', url: f.url, name: f.name });
        // An already-added feed is fine; anything else is reported.
        if (!res.ok && !/already added/i.test(res.error.message)) failed.push(f.name);
      }
      const prefsRes = await send({ type: 'settings/getPrefs' });
      if (prefsRes.ok) {
        const merged = [...prefsRes.value.followedTopics];
        for (const t of topics.filter((x) => x.box.checked).map((x) => x.topic)) {
          if (!merged.some((m) => m.toLowerCase() === t.toLowerCase())) merged.push(t);
        }
        await send({ type: 'settings/patchPrefs', patch: {
          followedTopics: merged.slice(0, MAX_FOLLOWED),
          summaryProfile: profile.value as ProfileId | 'auto',
        } });
      }
      if (failed.length > 0) {
        setText(status, `Saved. Could not add: ${failed.join(', ')}.`);
        return;
      }
      navigate({ view: 'feed' });
    })();
  } }, ['Apply']);

  render(
    content,
    el('div', { class: 'hint' }, [plan.usedAi
      ? 'Picked by your AI model. Review before applying.'
      : 'Matched by keywords. Add an AI key in Settings for smarter picks.']),
    el('div', { class: 'section-h' }, ['Sources']),
    ...(feeds.length > 0 ? feeds.map((f) => f.row) : [el('p', { class: 'hint' }, ['No extra sources matched — your country\'s built-in feeds still apply.'])]),
    el('div', { class: 'section-h', style: 'margin-top:12px;' }, ['Follow topics']),
    ...(topics.length > 0 ? topics.map((t) => t.row) : [el('p', { class: 'hint' }, ['No topics suggested.'])]),
    el('div', { class: 'field', style: 'margin-top:12px;' }, [el('label', {}, ['Summary profile']), profile]),
    el('div', { class: 'actions-row', style: 'margin-top:14px;' }, [
      el('button', { class: 'act-btn', onClick: () => askStep(content) }, ['Start over']),
      apply,
    ]),
    status,
  );
}
