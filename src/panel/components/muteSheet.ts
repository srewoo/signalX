/** "Hide from my news" for the outlets on a story, or a topic the reader types. */

import { el, setText } from '../lib/dom';
import { send } from '../lib/messaging';
import { MAX_MUTED, type Preferences, type StoryCluster } from '../../shared/contracts';
import { openSheet } from './sheet';

type MuteField = 'mutedOutlets' | 'mutedTopics';

async function addMute(field: MuteField, value: string): Promise<string | null> {
  const prefs = await send({ type: 'settings/getPrefs' });
  if (!prefs.ok) return prefs.error.message;
  const current = prefs.value[field];
  if (current.some((m) => m.toLowerCase() === value.toLowerCase())) return null;
  if (current.length >= MAX_MUTED) return `You can hide ${MAX_MUTED}. Remove one in Settings first.`;
  const patch: Partial<Preferences> = { [field]: [...current, value] };
  const res = await send({ type: 'settings/patchPrefs', patch });
  return res.ok ? null : res.error.message;
}

export function openMuteSheet(cluster: StoryCluster): void {
  const status = el('div', { class: 'hint', 'aria-live': 'polite' }, ['You can undo this in Settings, under Hidden from your news.']);
  const mute = async (field: MuteField, value: string): Promise<boolean> => {
    const problem = await addMute(field, value);
    setText(status, problem ?? `${value} is hidden from now on. Undo it in Settings.`);
    return !problem;
  };

  const outlets = [...new Set(cluster.articles.map((a) => a.sourceName))];
  const rows = outlets.map((name) => {
    const btn: HTMLButtonElement = el('button', { class: 'opt-row', onClick: () => {
      void mute('mutedOutlets', name).then((ok) => { btn.disabled = ok; });
    } }, [`Hide ${name}`]);
    return btn;
  });

  const input = el('input', { class: 'input', type: 'text', placeholder: 'Topic, person or team', 'aria-label': 'Topic to hide' });
  input.maxLength = 80;
  const add = el('button', { class: 'act-btn', onClick: () => {
    const topic = input.value.trim();
    if (topic) void mute('mutedTopics', topic).then((ok) => { if (ok) input.value = ''; });
  } }, ['Hide topic']);

  openSheet('Hide from my news', [...rows, el('div', { class: 'add-row' }, [input, add]), status]);
}
