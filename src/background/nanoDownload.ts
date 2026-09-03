import type { NanoDownloadEvent } from '../shared/contracts';
import { downloadNanoModel } from './llm/providers/nano';

/**
 * Port handler for the on-device model download. The fetch is multi-gigabyte
 * and can run for minutes, so progress is streamed to the settings screen
 * rather than returned from a request. Disconnecting the port aborts it.
 */

function post(port: chrome.runtime.Port, evt: NanoDownloadEvent): void {
  try {
    port.postMessage(evt);
  } catch {
    /* port already closed; drop */
  }
}

export function attachNanoDownloadPort(port: chrome.runtime.Port): void {
  const controller = new AbortController();
  port.onDisconnect.addListener(() => controller.abort());

  void (async () => {
    // Chrome reports `loaded` as a 0..1 fraction; clamp defensively so a
    // future unit change can't drive the progress bar past 100%.
    const res = await downloadNanoModel((fraction) => {
      if (controller.signal.aborted) return;
      post(port, { type: 'progress', fraction: Math.min(Math.max(fraction, 0), 1) });
    }, controller.signal);

    if (controller.signal.aborted) return; // user closed settings mid-download
    if (res.ok) post(port, { type: 'done', availability: res.value.availability });
    else post(port, { type: 'error', error: res.error });
    port.disconnect();
  })();
}
