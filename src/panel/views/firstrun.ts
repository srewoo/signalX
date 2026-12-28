/**
 * First run. Shown until the reader sets up AI or skips it. When Chrome's own
 * model can run here, one click turns on AI with no key; otherwise the choice
 * leads to Settings. Skipping is remembered.
 */

import { el, render, setText } from '../lib/dom';
import { topbar } from '../components/chrome';
import { pageFooter } from '../components/footer';
import { openNanoDownload, send } from '../lib/messaging';
import { navigate, navEpoch, type AppContext } from '../router';
import { enableNano } from './settingsNano';

const SKIP_KEY = 'signalx-skip-onboarding';

export function hasSkippedOnboarding(): boolean {
  try {
    return localStorage.getItem(SKIP_KEY) === '1';
  } catch {
    return false;
  }
}

function markSkipped(): void {
  try {
    localStorage.setItem(SKIP_KEY, '1');
  } catch {
    // localStorage unavailable: the user simply sees first run again.
  }
}

export function renderFirstRun(root: HTMLElement, ctx: AppContext): void {
  const ai = el('div', { class: 'welcome-ai' }, ownKeyOption(true));
  const content = el('div', { class: 'content' }, [
    el('section', { class: 'lead welcome' }, [
      el('h2', {}, ['See which stories the most outlets are covering']),
      el('p', {}, [
        'SignalX groups the same story from different outlets, so you read it once. Headlines and search need no account or key.',
      ]),
    ]),
    el('div', { class: 'welcome-steps' }, [
      ai,
      el('button', { class: 'act-btn', onClick: () => { markSkipped(); navigate({ view: 'setup' }); } }, ['Choose my topics']),
      el('button', { class: 'act-btn borderless', onClick: () => { markSkipped(); navigate({ view: 'feed' }); } }, ['Skip to headlines']),
    ]),
    pageFooter(),
  ]);
  render(root, topbar('SignalX', null), content);
  void offerFreeAi(ai, ctx);
}

function ownKeyOption(primary: boolean): readonly HTMLElement[] {
  return [
    el('button', { class: primary ? 'act-btn primary' : 'act-btn', onClick: () => navigate({ view: 'settings' }) }, [
      primary ? 'Set up AI summaries' : 'Use my own AI key',
    ]),
    el('p', { class: 'hint' }, [primary
      ? 'Needs a key from an AI company. Settings shows where to get one, including one with a free tier.'
      : 'Better on long stories. You pay the AI company for what you use.']),
  ];
}

/** Put Chrome's free model first when this computer can run it. */
async function offerFreeAi(host: HTMLElement, ctx: AppContext): Promise<void> {
  const e = navEpoch();
  const res = await send({ type: 'nano/status' });
  if (navEpoch() !== e || !res.ok || res.value.availability === 'unavailable') return;
  const ready = res.value.availability === 'available';
  const status = el('p', { class: 'hint', 'aria-live': 'polite' }, [
    ready
      ? "Uses the AI model built into Chrome. No key, no cost, and articles stay on this computer."
      : "Downloads the AI model built into Chrome, a few GB, once. No key, no cost, and articles stay on this computer.",
  ]);
  const finish = async (): Promise<void> => {
    if (await enableNano(ctx)) navigate({ view: 'feed' });
    else fail('Could not turn on AI. Try again.');
  };
  const fail = (message: string): void => {
    button.disabled = false;
    setText(status, message);
  };
  const button = el('button', { class: 'act-btn primary', onClick: () => {
    button.disabled = true;
    if (ready) {
      void finish();
      return;
    }
    setText(status, 'Starting the download…');
    openNanoDownload({
      onProgress: (f) => setText(status, `Downloading, ${Math.round(f * 100)}%. You can keep this open and wait.`),
      onDone: (a) => {
        // The reader may have moved on while it downloaded; do not pull them back.
        if (navEpoch() !== e) return;
        if (a === 'available') void finish();
        else fail('The model is not ready yet. Try again in a few minutes.');
      },
      onError: fail,
    });
  } }, [ready ? 'Turn on free AI summaries' : 'Download free AI']);
  render(host, button, status, ...ownKeyOption(false));
}
