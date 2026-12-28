/** Settings: followed topics, notifications, hidden outlets and topics, ratings. */

import { el, render } from '../lib/dom';
import { prefRow, switchControl } from '../components/controls';
import { listEditor } from '../components/listEditor';
import { send } from '../lib/messaging';
import { MAX_FOLLOWED_TOPICS, MAX_MUTED, type FeedbackReason, type Preferences } from '../../shared/contracts';

type ListPref = 'followedTopics' | 'mutedOutlets' | 'mutedTopics';

const saveList = (field: ListPref) => async (items: readonly string[]): Promise<readonly string[] | null> => {
  const patch: Partial<Preferences> = { [field]: items };
  const res = await send({ type: 'settings/patchPrefs', patch });
  return res.ok ? res.value[field] : null;
};

export function followedTopicsField(prefs: Preferences): HTMLElement {
  return listEditor({
    label: 'Followed topics',
    hint: 'They appear on your feed, in your briefing and in alerts.',
    placeholder: 'Topic to follow',
    empty: 'You follow no topics yet.',
    items: prefs.followedTopics,
    max: MAX_FOLLOWED_TOPICS,
    save: saveList('followedTopics'),
  }).node;
}

export function mutedFields(prefs: Preferences): HTMLElement {
  const outlets = listEditor({
    label: 'Hidden outlets',
    hint: 'Their articles are left out of your feed, searches and alerts.',
    placeholder: 'Outlet name',
    empty: 'No outlets hidden.',
    items: prefs.mutedOutlets,
    max: MAX_MUTED,
    save: saveList('mutedOutlets'),
  });
  void send({ type: 'sources/roster', country: prefs.country }).then((res) => {
    if (res.ok) outlets.suggest(res.value.map((s) => s.sourceName));
  });
  const topics = listEditor({
    label: 'Hidden topics',
    hint: 'Stories with these words in the headline are left out.',
    placeholder: 'Topic, person or team',
    empty: 'No topics hidden.',
    items: prefs.mutedTopics,
    max: MAX_MUTED,
    save: saveList('mutedTopics'),
  });
  return el('div', {}, [outlets.node, topics.node]);
}

export function digestRow(prefs: Preferences): HTMLElement {
  const control = switchControl('Topic alerts', prefs.digestEnabled, (next) => {
    control.set(next);
    void send({ type: 'settings/patchPrefs', patch: { digestEnabled: next } });
  });
  return prefRow(
    'Topic alerts',
    control.node,
    'Checks your followed topics every 6 hours. You get one notification with the headlines, only for stories you have not been told about and that at least 2 outlets carry.',
  );
}

const hourLabel = (hour: number): string =>
  new Date(2000, 0, 1, hour).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

/** Switch and time for the daily briefing notification. */
export function briefingRow(prefs: Preferences): HTMLElement {
  const time = el('select', { class: 'select', 'aria-label': 'Briefing time' },
    Array.from({ length: 24 }, (_, h) => el('option', { value: String(h) }, [hourLabel(h)])));
  time.value = String(prefs.briefingHour);
  time.hidden = !prefs.briefingEnabled;
  time.addEventListener('change', () => {
    void send({ type: 'settings/patchPrefs', patch: { briefingHour: Number(time.value) } });
  });
  const control = switchControl('Daily briefing', prefs.briefingEnabled, (next) => {
    control.set(next);
    time.hidden = !next;
    void send({ type: 'settings/patchPrefs', patch: { briefingEnabled: next } });
  });
  const row = prefRow('Daily briefing', control.node, 'One notification a day with the main stories. Chrome must be running at that time.');
  row.appendChild(time);
  return row;
}

const EFFECTS: Record<FeedbackReason, string> = {
  'too-long': 'shorter',
  'missing-detail': 'more detailed',
  inaccurate: 'stricter about facts',
};

export function ratingsSection(): HTMLElement {
  const host = el('div', { class: 'field' });
  const paint = async (): Promise<void> => {
    const res = await send({ type: 'feedback/stats' });
    const label = el('label', {}, ['Your ratings']);
    if (!res.ok) {
      render(host, label, el('div', { class: 'hint' }, ['Could not load your ratings. Reopen Settings to try again.']));
      return;
    }
    const { up, down, adjustments } = res.value;
    const effect = adjustments.length > 0
      ? `Because of your reports, new summaries are ${adjustments.map((a) => EFFECTS[a]).join(' and ')}.`
      : 'Report the same problem twice and new summaries adjust.';
    render(
      host,
      label,
      el('div', { class: 'hint' }, [`${up} useful, ${down} not useful. ${effect}`]),
      up + down > 0
        ? el('button', { class: 'act-btn wide', onClick: () => { void send({ type: 'feedback/clear' }).then(paint); } }, ['Clear ratings'])
        : null,
    );
  };
  void paint();
  return host;
}
