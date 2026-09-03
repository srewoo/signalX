/**
 * Standing quality notice shown while Chrome's free on-device model is the
 * active provider. Nano's context window is a fraction of a cloud model's, so
 * SignalX trims long articles before sending them — the user should know a
 * summary may be missing detail rather than assume the story had none.
 *
 * Dismissal lasts for the panel session only, and is keyed to the provider, so
 * switching away and back shows it again.
 */

import { el } from '../lib/dom';
import { icon } from '../lib/icons';
import type { AppContext } from '../router';

const DISMISS_KEY = 'signalx.nanoBannerDismissed';

const MESSAGE =
  "You're on Chrome's free built-in AI. Summaries run on your device and may miss " +
  "details — long articles are trimmed to fit the model's smaller limit.";

function dismissed(): boolean {
  try {
    return sessionStorage.getItem(DISMISS_KEY) === '1';
  } catch {
    return false; // storage blocked — show the notice rather than hide it
  }
}

function rememberDismissal(): void {
  try {
    sessionStorage.setItem(DISMISS_KEY, '1');
  } catch {
    /* non-fatal: the banner simply returns on the next render */
  }
}

/** Reset the dismissal (called when the provider changes). */
export function resetNanoBanner(): void {
  try {
    sessionStorage.removeItem(DISMISS_KEY);
  } catch {
    /* nothing to reset */
  }
}

/** The banner, or null when Nano isn't active or the user dismissed it. */
export function nanoBanner(ctx: AppContext): HTMLElement | null {
  if (ctx.providerId !== 'nano' || dismissed()) return null;

  const banner = el('div', { class: 'nano-banner', role: 'status' }, [
    icon('alert-triangle', 14),
    el('span', { class: 'nano-banner-text' }, [MESSAGE]),
  ]);
  banner.appendChild(
    el('button', {
      class: 'nano-banner-x',
      'aria-label': 'Dismiss',
      onClick: () => {
        rememberDismissal();
        banner.remove();
      },
    }, [icon('x', 14)]),
  );
  return banner;
}
