/**
 * Settings sections added in v1.3: AI spend + budget cap, deep-summaries
 * permission toggle, session-only key mode, custom RSS feeds, and the honest
 * security note. Split out of settings.ts to respect the 300-line file cap.
 */

import { el, render, setText } from '../lib/dom';
import { icon } from '../lib/icons';
import { send } from '../lib/messaging';
import type { CustomFeed, KeyStorage, Preferences } from '../../shared/contracts';

// ── AI spend + monthly budget ──

export function usageSection(prefs: Preferences): HTMLElement {
  const spend = el('div', { class: 'hint', style: 'margin:0 0 8px;' }, ['Loading spend…']);
  void (async () => {
    const res = await send({ type: 'usage/get' });
    if (!res.ok) {
      setText(spend, 'Could not load spend.');
      return;
    }
    const u = res.value;
    setText(spend, `This month (${u.month}): ~$${u.totalUsd.toFixed(3)} across ${u.requests} AI request${u.requests === 1 ? '' : 's'}.`);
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
    void send({ type: 'settings/setPrefs', prefs: { ...prefs, monthlyBudgetUsd: budget } });
  });

  return el('div', { class: 'field' }, [
    el('label', {}, ['AI spend & monthly budget (USD)']),
    spend,
    input,
    el('div', { class: 'hint', style: 'margin-top:6px;' }, ['AI requests stop when the cap is reached. Leave empty for no cap. Costs are estimates.']),
  ]);
}

// ── Deep summaries (optional all-https host permission) ──

// chrome.permissions wants a mutable Permissions object — build fresh each call.
const deepOrigins = (): chrome.permissions.Permissions => ({ origins: ['https://*/*'] });

export function deepSummariesRow(): HTMLElement {
  const state = el('span', { class: 'hint', style: 'margin:0;' }, ['…']);
  const toggle = el('button', { class: 'toggle off', 'aria-label': 'Deep summaries' });

  const paint = (granted: boolean): void => {
    toggle.className = granted ? 'toggle' : 'toggle off';
    setText(state, granted ? 'On' : 'Off');
  };
  void chrome.permissions.contains(deepOrigins()).then(paint).catch(() => paint(false));

  toggle.addEventListener('click', () => {
    void (async () => {
      const granted = await chrome.permissions.contains(deepOrigins()).catch(() => false);
      if (granted) {
        await chrome.permissions.remove(deepOrigins()).catch(() => false);
        paint(false);
      } else {
        // Must be called inside the click gesture; Chrome shows its own prompt.
        const ok = await chrome.permissions.request(deepOrigins()).catch(() => false);
        paint(ok);
      }
    })();
  });

  return el('div', {}, [
    el('div', { class: 'pref-row' }, [
      'Deep summaries (fetch full articles)',
      el('div', { style: 'display:flex; align-items:center; gap:8px;' }, [state, toggle]),
    ]),
    el('div', { class: 'hint', style: 'margin-top:-4px;' }, [
      'When on, SignalX fetches the full text of the articles in a story (needs permission to read https sites) so summaries quote real details instead of headlines. Pages are parsed locally; only text goes to your AI provider.',
    ]),
  ]);
}

// ── Key storage mode ──

export function keyStorageRow(current: KeyStorage, onChange: (k: KeyStorage) => void): HTMLElement {
  const make = (value: KeyStorage, label: string): HTMLButtonElement =>
    el('button', {
      class: value === current ? 'chip on' : 'chip',
      'aria-pressed': value === current,
      onClick: () => {
        if (value !== current) onChange(value);
      },
    }, [label]);
  return el('div', { class: 'field' }, [
    el('label', {}, ['Key storage']),
    el('div', { class: 'chips inline' }, [
      make('persistent', 'Keep on this device'),
      make('session', 'This browser session only'),
    ]),
    el('div', { class: 'hint', style: 'margin-top:6px;' }, ['Session-only keys are forgotten when you quit the browser.']),
  ]);
}

// ── Custom RSS feeds ──

export function customFeedsSection(): HTMLElement {
  const list = el('div', {});
  const status = el('div', { class: 'hint', style: 'margin-top:6px;' }, []);
  const nameInput = el('input', { class: 'input', type: 'text', placeholder: 'Name (e.g. My Local Paper)', 'aria-label': 'Feed name' });
  const urlInput = el('input', { class: 'input', type: 'text', placeholder: 'https://example.com/rss.xml', 'aria-label': 'Feed URL', style: 'margin-top:8px;' });

  const repaint = async (): Promise<void> => {
    const res = await send({ type: 'sources/listCustom' });
    const feeds: readonly CustomFeed[] = res.ok ? res.value : [];
    render(list, ...feeds.map((f) => feedRow(f, () => void repaint())), feeds.length === 0
      ? el('div', { class: 'hint' }, ['No custom feeds yet. They appear in the Top feed for every country.'])
      : null);
  };
  void repaint();

  const add = el('button', { class: 'act-btn', style: 'margin-top:8px;', onClick: () => {
    void (async () => {
      const url = urlInput.value.trim();
      const name = nameInput.value.trim() || hostnameOf(url) || 'Custom feed';
      if (!/^https:\/\//i.test(url)) {
        setText(status, 'Enter an https:// feed URL.');
        return;
      }
      // Per-origin permission must be requested inside the click gesture.
      const origin = `${new URL(url).origin}/*`;
      const granted = await chrome.permissions
        .request({ origins: [origin] })
        .catch(() => false);
      if (!granted) {
        setText(status, 'Site permission declined — the feed cannot be fetched.');
        return;
      }
      setText(status, 'Validating feed…');
      const res = await send({ type: 'sources/addCustom', url, name });
      if (!res.ok) {
        setText(status, res.error.message);
        return;
      }
      setText(status, `Added "${res.value.name}".`);
      urlInput.value = '';
      nameInput.value = '';
      await repaint();
    })();
  } }, ['Add feed']);

  return el('div', { class: 'field' }, [
    el('label', {}, ['Custom RSS feeds']),
    list,
    nameInput,
    urlInput,
    el('div', { class: 'actions-row' }, [add]),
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
  const remove = el('button', { class: 'fb-btn', 'aria-label': `Remove ${feed.name}`, title: 'Remove feed', onClick: () => {
    void send({ type: 'sources/removeCustom', id: feed.id }).then(onRemoved);
  } }, [icon('x', 14)]);
  return el('div', { class: 'pref-row' }, [
    el('div', {}, [
      el('div', {}, [feed.name]),
      el('div', { class: 'hint', style: 'margin:0;' }, [hostnameOf(feed.url)]),
    ]),
    remove,
  ]);
}

// ── Digest notifications ──

export function digestRow(prefs: Preferences): HTMLElement {
  let enabled = prefs.digestEnabled;
  const state = el('span', { class: 'hint', style: 'margin:0;' }, [enabled ? 'On' : 'Off']);
  const toggle = el('button', {
    class: enabled ? 'toggle' : 'toggle off',
    'aria-label': 'Digest notifications',
    onClick: () => {
      enabled = !enabled;
      toggle.className = enabled ? 'toggle' : 'toggle off';
      setText(state, enabled ? 'On' : 'Off');
      void send({ type: 'settings/setPrefs', prefs: { ...prefs, digestEnabled: enabled } });
    },
  });
  return el('div', {}, [
    el('div', { class: 'pref-row' }, [
      'Digest notifications',
      el('div', { style: 'display:flex; align-items:center; gap:8px;' }, [state, toggle]),
    ]),
    el('div', { class: 'hint', style: 'margin-top:-4px;' }, [
      'Every 6 hours, checks your followed topics and notifies you once when new stories appear. Follow topics from the search screen first.',
    ]),
  ]);
}

// ── Source health ──

export function sourceHealthSection(): HTMLElement {
  const host = el('div', {});
  void (async () => {
    const res = await send({ type: 'sources/health' });
    if (!res.ok) return;
    const degraded = res.value.filter((h) => h.consecutiveFailures >= 3);
    if (degraded.length === 0) {
      render(host, el('div', { class: 'hint' }, ['All news sources are fetching normally.']));
      return;
    }
    render(
      host,
      ...degraded.map((h) =>
        el('div', { class: 'pref-row' }, [
          el('div', {}, [
            el('div', {}, [h.sourceId]),
            el('div', { class: 'hint', style: 'margin:0;' }, [
              `${h.consecutiveFailures} consecutive failed fetches` +
                (h.lastOkAt ? ` · last OK ${new Date(h.lastOkAt).toLocaleDateString()}` : ' · never succeeded'),
            ]),
          ]),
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
      'Your API key never leaves this device except to your chosen AI provider — never to SignalX servers. ' +
        'It is encrypted at rest in Chrome storage, but the encryption key also lives on this device, so it cannot protect against someone with access to this Chrome profile. ' +
        'Use a scoped key with a low spending limit, or choose session-only storage above.',
    ]),
  ]);
}
