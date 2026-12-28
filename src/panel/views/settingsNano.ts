/**
 * Settings card for Chrome's built-in AI (Gemini Nano): availability probe,
 * one-time model download with live progress, and the hardware requirements
 * shown when the device can't run it.
 */

import { el, setText } from '../lib/dom';
import { icon } from '../lib/icons';
import { send, openNanoDownload } from '../lib/messaging';
import { resetNanoBanner } from '../components/nanoBanner';
import { defaultModel } from '../lib/catalog';
import type { AppContext } from '../router';
import type { NanoAvailability } from '../../shared/contracts';

const REQUIREMENTS =
  'Needs Chrome 138+ on desktop (Windows, macOS or Linux) with ~22 GB free disk ' +
  'space and a supported GPU.';

function statusLine(availability: NanoAvailability): HTMLElement {
  switch (availability) {
    case 'available':
      return el('div', { class: 'key-status' }, [
        icon('check', 14),
        el('span', {}, ['Ready. Runs on your device, free and private']),
      ]);
    case 'downloading':
      return el('div', { class: 'key-status pending' }, ['Model is downloading…']);
    case 'downloadable':
      return el('div', { class: 'key-status pending' }, ['Model not downloaded yet']);
    default:
      return el('div', { class: 'key-status bad' }, [
        icon('x', 14),
        el('span', {}, ['Not supported on this device']),
      ]);
  }
}

/**
 * The Nano card. `onReady` fires once the model reaches 'available' so the
 * settings screen can mark the provider verified and persist it.
 */
export function nanoField(
  initial: NanoAvailability,
  onReady: () => void,
): HTMLElement {
  let availability = initial;
  const status = el('div', {}, [statusLine(availability)]);
  const progress = el('div', { class: 'hint', 'aria-live': 'polite' }, []);
  const actions = el('div', { class: 'actions-row' }, []);

  const redraw = (): void => {
    status.replaceChildren(statusLine(availability));
    actions.replaceChildren();
    if (availability === 'downloadable' || availability === 'downloading') {
      actions.appendChild(downloadButton());
    }
    if (availability === 'unavailable') {
      setText(progress, REQUIREMENTS);
    }
  };

  function downloadButton(): HTMLButtonElement {
    const btn = el('button', { class: 'act-btn' }, ['Download model']);
    btn.addEventListener('click', () => {
      btn.disabled = true;
      setText(progress, 'Starting download…');
      openNanoDownload({
        onProgress: (fraction) => {
          setText(progress, `Downloading model… ${Math.round(fraction * 100)}%`);
        },
        onDone: (next) => {
          availability = next;
          setText(progress, next === 'available' ? 'Model ready.' : '');
          redraw();
          if (next === 'available') onReady();
        },
        onError: (message) => {
          btn.disabled = false;
          setText(progress, message);
        },
      });
    });
    return btn;
  }

  redraw();
  return el('div', { class: 'field' }, [
    el('label', {}, ['Chrome built-in AI']),
    el('div', { class: 'hint' }, [
      'No API key and no cost. Gemini Nano runs inside Chrome on your machine, ' +
        'so article text never leaves your device. Quality is lower than the cloud ' +
        'models and long stories are trimmed to fit.',
    ]),
    status,
    progress,
    actions,
  ]);
}

/** Save the on-device model as the provider. It has no key to verify. */
export async function enableNano(ctx: AppContext): Promise<boolean> {
  const res = await send({
    type: 'settings/setProvider',
    settings: { provider: 'nano', apiKey: '', model: defaultModel('nano'), keyStorage: 'persistent' },
  });
  if (!res.ok) return false;
  ctx.hasProvider = true;
  ctx.providerId = 'nano';
  resetNanoBanner();
  return true;
}

/** Probe the on-device model's readiness. Never throws; 'unavailable' on error. */
export async function fetchNanoAvailability(): Promise<NanoAvailability> {
  const res = await send({ type: 'nano/status' });
  return res.ok ? res.value.availability : 'unavailable';
}
