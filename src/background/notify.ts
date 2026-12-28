import { log } from './logger';

/** Notifications and opening the panel from them. */

const PANEL_PATH = 'src/panel/panel.html';

export function notify(id: string, title: string, message: string): void {
  try {
    chrome.notifications.create(id, { type: 'basic', iconUrl: 'icons/icon128.png', title, message });
  } catch (e) {
    log.warn('notification failed', { id, reason: e instanceof Error ? e.name : 'unknown' });
  }
}

/**
 * Open the panel beside the active tab. Chrome only allows that straight from a
 * user gesture and may not count a notification click as one, so fall back to
 * the same page in a tab: a click must always lead somewhere.
 */
export async function openPanelFromNotification(): Promise<void> {
  try {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    if (tab?.id === undefined) throw new Error('no active tab');
    await chrome.sidePanel.setOptions({ tabId: tab.id, path: PANEL_PATH, enabled: true });
    await chrome.sidePanel.open({ tabId: tab.id });
  } catch (e) {
    log.warn('side panel refused; opening a tab', { reason: e instanceof Error ? e.name : 'unknown' });
    await chrome.tabs.create({ url: chrome.runtime.getURL(PANEL_PATH) });
  }
}
