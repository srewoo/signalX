/**
 * Settings sections: AI spend + budget cap, deep-summaries permission switch,
 * key storage, custom RSS feeds, source health and the security note.
 */

import { el, render, setText } from '../lib/dom';
import { icon } from '../lib/icons';
import { prefRow, segmented, switchControl } from '../components/controls';
import { send } from '../lib/messaging';
import type { CustomFeed, KeyStorage, Preferences } from '../../shared/contracts';

// ── AI spend + monthly budget ──

export function usageSection(prefs: Preferences): HTMLElement {
  const spend = el('div', { class: 'spend hint' }, ['Loading spend…']);
  void (async () => {
    const res = await send({ type: 'usage/get' });
    if (!res.ok) {
      setText(spend, 'Could not load spend. Reopen Settings to try again.');
      return;
    }
    const u = res.value;
    render(
      spend,
      el('b', {}, [`$${u.totalUsd.toFixed(3)}`]),
      ` estimated in ${u.month}, ${u.requests} AI request${u.requests === 1 ? '' : 's'}`,
    );
  })();

  const input = el('input', {
    class: 'input', type: 'number', 'aria-label': 'Monthly AI budget in USD',
    value: prefs.monthlyBudgetUsd > 0 ? String(prefs.monthlyBudgetUsd) : '',
    placeholder: 'No cap',
  });
  input.min = '0';
  input.step = '0.5';
  input.addEventListener('change', () => {
    const v = Number(input.value);
    const budget = Number.isFinite(v) && v > 0 ? Math.min(v, 10_000) : 0;
    void send({ type: 'settings/patchPrefs', patch: { monthlyBudgetUsd: budget } });
  });

  return el('div', { class: 'field' }, [
    el('label', {}, ['AI spend & monthly budget (USD)']),
    spend,
    input,
    el('div', { class: 'hint' }, ['AI requests stop when the cap is reached. Leave empty for no cap.']),
  ]);
}

// ── Deep summaries (optional all-https host permission) ──

// chrome.permissions wants a mutable Permissions object: build fresh each call.
const deepOrigins = (): chrome.permissions.Permissions => ({ origins: ['https://*/*'] });

export function deepSummariesRow(): HTMLElement {
  const control = switchControl('Deep summaries', false, () => {
    void (async () => {
      const granted = await chrome.permissions.contains(deepOrigins()).catch(() => false);
      if (granted) {
        await chrome.permissions.remove(deepOrigins()).catch(() => false);
        control.set(false);
      } else {
        // Must be called inside the click gesture; Chrome shows its own prompt.
        control.set(await chrome.permissions.request(deepOrigins()).catch(() => false));
      }
    })();
  });
  void chrome.permissions.contains(deepOrigins()).then(control.set).catch(() => control.set(false));

  return prefRow(
    'Deep summaries',
    control.node,
    'Reads the full articles in a story, so summaries quote real details instead of headlines. Chrome will ask for permission to read https sites. Pages are parsed on your device; only text goes to your AI provider.',
  );
}

// ── Key storage mode ──

export function keyStorageRow(current: KeyStorage, onChange: (k: KeyStorage) => void): HTMLElement {
  return el('div', { class: 'field' }, [
    el('label', {}, ['Key storage']),
    segmented('Key storage', [
      { value: 'persistent', label: 'Keep on device' },
      { value: 'session', label: 'This session only' },
    ], current, onChange),
    el('div', { class: 'hint' }, ['Session-only keys are forgotten when you quit the browser.']),
  ]);
}

// ── Custom RSS feeds ──

export function customFeedsSection(): HTMLElement {
  const list = el('div', {});
  const status = el('div', { class: 'hint', 'aria-live': 'polite' }, []);
  const nameInput = el('input', { class: 'input', type: 'text', placeholder: 'Name (optional)', 'aria-label': 'Feed name' });
  const urlInput = el('input', { class: 'input', type: 'text', placeholder: 'https://example.com/rss.xml', 'aria-label': 'Feed URL' });

  const repaint = async (): Promise<void> => {
    const res = await send({ type: 'sources/listCustom' });
    const feeds: readonly CustomFeed[] = res.ok ? res.value : [];
    render(list, ...feeds.map((f) => feedRow(f, () => void repaint())), feeds.length === 0
      ? el('div', { class: 'hint' }, ['None added. Feeds you add appear under Top for every country.'])
      : null);
  };
  void repaint();

  const onAdd = async (): Promise<void> => {
    const url = urlInput.value.trim();
    const host = hostnameOf(url);
    const name = nameInput.value.trim() || host || 'Custom feed';
    if (!/^https:\/\//i.test(url) || !host) {
      setText(status, 'Enter a full feed address that starts with https://');
      return;
    }
    // Per-origin permission must be requested inside the click gesture.
    const granted = await chrome.permissions
      .request({ origins: [`${new URL(url).origin}/*`] })
      .catch(() => false);
    if (!granted) {
      setText(status, 'Chrome was not given permission to read that site, so the feed was not added.');
      return;
    }
    setText(status, 'Checking feed…');
    const res = await send({ type: 'sources/addCustom', url, name });
    if (!res.ok) {
      setText(status, res.error.message);
      return;
    }
    setText(status, `Added "${res.value.name}".`);
    urlInput.value = '';
    nameInput.value = '';
    await repaint();
  };

  return el('div', { class: 'field' }, [
    el('label', {}, ['Custom RSS feeds']),
    list,
    urlInput,
    nameInput,
    el('div', { class: 'actions-row' }, [el('button', { class: 'act-btn', onClick: () => void onAdd() }, ['Add feed'])]),
    status,
  ]);
}

function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

function feedRow(feed: CustomFeed, onRemoved: () => void): HTMLElement {
  const remove = el('button', { class: 'row-remove', 'aria-label': `Remove ${feed.name}`, title: 'Remove feed', onClick: () => {
    void send({ type: 'sources/removeCustom', id: feed.id }).then(onRemoved);
  } }, [icon('trash', 16)]);
  return el('div', { class: 'pref-row' }, [
    el('div', {}, [
      el('div', {}, [feed.name]),
      el('div', { class: 'hint' }, [hostnameOf(feed.url)]),
    ]),
    remove,
  ]);
}

// ── Source health ──

export function sourceHealthSection(): HTMLElement {
  const host = el('div', { class: 'hint' }, ['Checking sources…']);
  void (async () => {
    const res = await send({ type: 'sources/health' });
    if (!res.ok) {
      setText(host, 'Could not check sources. Reopen Settings to try again.');
      return;
    }
    const degraded = res.value.filter((h) => h.consecutiveFailures >= 3);
    if (degraded.length === 0) {
      setText(host, 'No source is failing repeatedly.');
      return;
    }
    render(
      host,
      ...degraded.map((h) =>
        el('div', {}, [
          `${h.sourceId}: ${h.consecutiveFailures} failed fetches in a row, ` +
            (h.lastOkAt ? `last worked ${new Date(h.lastOkAt).toLocaleDateString()}` : 'never worked'),
        ]),
      ),
    );
  })();
  return el('div', { class: 'field' }, [el('label', {}, ['Source health']), host]);
}

// ── Honest security note ──

export function honestSecurityNote(): HTMLElement {
  return el('div', { class: 'secure-note' }, [
    icon('lock', 16),
    el('span', {}, [
      'Your API key goes only to the AI provider you choose, never to SignalX. ' +
        'It is encrypted in Chrome storage, but the encryption key is on this device too, so it cannot protect against someone with access to this Chrome profile. ' +
        'Use a scoped key with a low spending limit, or keep the key for this session only.',
    ]),
  ]);
}
