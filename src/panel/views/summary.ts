/**
 * AI Summary (prototype screens 2-5, 9). Short/Detailed/Keyfacts tabs; streaming
 * state (text fills "what happened" with a blinking cursor, skeletons for later
 * sections, a Stop control disconnects the port); complete state with gen-meta +
 * feedback + regenerate + compare/sources actions; all AppErrorCode error cards; save sheet.
 */

import { el, render } from '../lib/dom';
import { icon } from '../lib/icons';
import { backbar, iconAction } from '../components/chrome';
import { nanoBanner } from '../components/nanoBanner';
import { errorCard, type ErrorActions } from '../components/errorCard';
import { skelLine } from '../components/skeletons';
import { openSaveSheet } from '../components/saveSheet';
import { SUMMARY_TABS, provider } from '../lib/catalog';
import { openSummaryStream, send, type StreamController } from '../lib/messaging';
import { navigate, navEpoch, onLeave, type AppContext } from '../router';
import { renderSummarySections } from './summarySections';
import { exportButton, timelineSection } from './summaryExtras';
import { researchSection } from './research';
import type { StoryCluster, SummaryType, Summary, SummarySections } from '../../shared/contracts';

interface Session {
  readonly content: HTMLElement;
  readonly ctx: AppContext;
  readonly cluster: StoryCluster;
  readonly stopBtn: HTMLButtonElement;
  type: SummaryType;
  controller: StreamController | undefined;
  partial: Partial<Record<keyof SummarySections, string>>;
}

const PANEL_ID = 'sum-panel';

export function renderSummary(root: HTMLElement, ctx: AppContext, cluster: StoryCluster, type: SummaryType): void {
  // The streamed/complete body is the single tabpanel the length tabs control.
  const content = el('div', { class: 'content', id: PANEL_ID, role: 'tabpanel', tabindex: 0 });
  const stopBtn = el('button', { class: 'stop-btn', 'aria-label': 'Stop generating', onClick: () => session.controller?.stop() }, [icon('square', 14), el('span', {}, ['Stop'])]);
  const session: Session = { content, ctx, cluster, stopBtn, type, controller: undefined, partial: {} };

  // Any navigation away (nav rail, error-card → settings, back) must close the
  // stream port; otherwise the background keeps streaming and billing into a
  // detached DOM.
  onLeave(() => session.controller?.stop());

  render(root, plainBar(session), nanoBanner(ctx), content);
  void start(session);
}

/** Top bar without the Stop control (keyless / cached / complete / error states). */
function plainBar(s: Session): HTMLElement {
  return backbar('Back', () => { s.controller?.stop(); navigate({ view: 'feed' }); });
}

/**
 * Top bar WITH the Stop control. The stop button lives in the header so it is
 * (re)mounted on every stream — including a regenerate after completion — and
 * removed when the header is replaced on done/error. (A stopBtn detached by the
 * completion bar was the regenerate-with-no-Stop bug.)
 */
function streamingBar(s: Session): HTMLElement {
  return backbar('Back', () => { s.controller?.stop(); navigate({ view: 'feed' }); }, s.stopBtn);
}

/** Swap the panel's top bar in place. */
function setHeader(bar: HTMLElement): void {
  const head = document.getElementById('app')?.querySelector('header');
  if (head) head.replaceWith(bar);
}

function header(s: Session): HTMLElement {
  return el('h3', { class: 'summary-title' }, [s.cluster.headline]);
}

/** Length tabs — WAI-ARIA tabs with manual activation (arrows move focus; Enter/click activates). */
function tabs(s: Session): HTMLElement {
  const btns: HTMLButtonElement[] = [];
  const focusTab = (idx: number): void => {
    btns.forEach((b, j) => { b.tabIndex = j === idx ? 0 : -1; });
    btns[idx]?.focus();
  };
  SUMMARY_TABS.forEach((t, i) => {
    const selected = t.type === s.type;
    const b = el('button', {
      class: selected ? 'sum-tab on' : 'sum-tab',
      role: 'tab',
      id: `sum-tab-${t.type}`,
      'aria-selected': selected,
      tabindex: selected ? 0 : -1,
      onClick: () => {
        if (t.type === s.type) return;
        s.controller?.stop();
        s.type = t.type;
        void start(s);
      },
      onKeyDown: (e) => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        e.preventDefault();
        const dir = e.key === 'ArrowRight' ? 1 : -1;
        focusTab((i + dir + SUMMARY_TABS.length) % SUMMARY_TABS.length);
      },
    }, [t.label]);
    b.setAttribute('aria-controls', PANEL_ID);
    btns.push(b);
  });
  return el('div', { class: 'sum-tabs', role: 'tablist', 'aria-label': 'Summary length' }, btns);
}

/** Original-coverage list shown on the keyless summary screen. */
function keylessSources(s: Session): HTMLElement {
  const rows = s.cluster.articles.map((a) =>
    el('button', { class: 'src-row', 'aria-label': `Open ${a.sourceName} article`, onClick: () => {
      void send({ type: 'tabs/openSources', urls: [a.url] });
    } }, [
      el('div', { class: 's-body' }, [
        el('div', { class: 's-name' }, [a.sourceName]),
        el('div', { class: 's-title' }, [a.title]),
      ]),
      icon('external-link', 14),
    ]),
  );
  return el('div', {}, [
    el('div', { class: 'section-h' }, ['Read the original coverage']),
    ...rows,
    el('button', { class: 'act-btn', style: 'width:100%; margin-top:4px;', onClick: () => {
      void send({ type: 'tabs/openSources', urls: s.cluster.articles.map((a) => a.url) });
    } }, [`Open all ${s.cluster.articles.length} in background tabs`]),
  ]);
}

async function start(s: Session): Promise<void> {
  if (!s.ctx.hasProvider) {
    // Keyless mode must never be a dead end: show the original coverage so the
    // story is still fully readable without an AI key.
    setHeader(plainBar(s));
    render(s.content, header(s), errorCard(
      { code: 'NO_KEY', message: 'Add an AI key in Settings to generate summaries. Headlines and search work without one.' },
      { onUpdateKey: () => navigate({ view: 'settings' }) },
    ), keylessSources(s));
    return;
  }

  const e = navEpoch();
  const cached = await send({ type: 'summary/get', clusterId: s.cluster.id, summaryType: s.type });
  // Bail if the user navigated away while the cache lookup was in flight.
  if (navEpoch() !== e) return;
  if (cached.ok && cached.value) {
    renderComplete(s, cached.value);
    return;
  }

  renderStreaming(s);
}

function renderStreaming(s: Session): void {
  s.partial = {};
  // (Re)mount the Stop control for this stream — this is what makes Stop
  // reappear when regenerating from a completed summary.
  setHeader(streamingBar(s));
  const cursor = el('span', { class: 'cursor' });
  // Announce streamed text to assistive tech as it fills in.
  const whatHappenedP = el('p', { 'aria-live': 'polite' }, [cursor]);

  render(
    s.content,
    header(s),
    el('div', { class: 'gen-meta' }, [
      el('span', { class: 'gen-live' }, [icon('sparkles', 13), el('span', {}, ['Generating…'])]),
      el('span', { class: 'dot' }),
      `reading ${s.cluster.articles.length} sources`,
    ]),
    tabs(s),
    block('What happened', whatHappenedP),
    skelBlock('Key events', 3),
    skelBlock('Important quotes', 1),
  );

  s.controller = openSummaryStream(
    { type: 'stream/start', clusterId: s.cluster.id, summaryType: s.type, cluster: s.cluster },
    {
      onDelta: (section, text) => {
        // The background emits the FULL progressively-parsed "whatHappened" text
        // each time (not an increment), so replace — appending would duplicate.
        s.partial[section] = text;
        if (section === 'whatHappened') {
          whatHappenedP.replaceChildren(document.createTextNode(text), cursor);
        }
      },
      onDone: (summary) => renderComplete(s, summary),
      onError: (error) => {
        setHeader(plainBar(s));
        render(s.content, header(s), tabs(s), errorCard(error, errorActions(s)));
      },
    },
  );
}

function renderComplete(s: Session, summary: Summary): void {
  setHeader(completeBar(s, summary));

  render(
    s.content,
    header(s),
    genMeta(s, summary),
    tabs(s),
    renderSummarySections(summary),
    feedbackRow(s),
    el('div', { class: 'actions-row', style: 'margin-top:10px;' }, [
      el('button', { class: 'act-btn primary', onClick: () => navigate({ view: 'compare', cluster: s.cluster }) }, [icon('arrow-left-right', 15), el('span', {}, ['Compare sources'])]),
      el('button', { class: 'act-btn', onClick: () => navigate({ view: 'sources', cluster: s.cluster }) }, [`Sources (${s.cluster.articles.length})`]),
      exportButton(s.cluster, summary),
    ]),
    researchSection(s.cluster),
    timelineSection(s.cluster),
  );
}

function completeBar(s: Session, summary: Summary): HTMLElement {
  const save = iconAction('bookmark', 'Save summary', () =>
    void openSaveSheet((folderId) => ({
      kind: 'summary',
      id: `${s.cluster.id}:${s.type}`,
      folderId,
      savedAt: new Date().toISOString(),
      headline: s.cluster.headline,
      summary,
    })),
  );
  const sources = iconAction('external-link', 'Open sources', () => navigate({ view: 'sources', cluster: s.cluster }));
  return backbar('Back', () => navigate({ view: 'feed' }), save, sources);
}

function genMeta(s: Session, summary: Summary): HTMLElement {
  const cost = summary.cached
    ? 'cached · $0.000'
    : `${summary.model} · ${(summary.latencyMs / 1000).toFixed(1)}s · ~$${summary.estCostUsd.toFixed(3)}`;
  return el('div', { class: 'gen-meta' }, [
    el('span', { class: 'ok' }, [icon('check', 13), el('span', {}, ['Generated'])]),
    el('span', { class: 'dot' }),
    `${s.cluster.articles.length} sources`,
    el('span', { class: 'dot' }),
    cost,
  ]);
}

function feedbackRow(s: Session): HTMLElement {
  const up = el('button', { class: 'fb-btn', 'aria-label': 'Useful', onClick: () => void submit('up') }, [icon('thumbs-up', 16)]);
  const down = el('button', { class: 'fb-btn', 'aria-label': 'Not useful', onClick: () => void submit('down') }, [icon('thumbs-down', 16)]);
  const regen = el('button', { class: 'fb-btn', title: 'Regenerate', 'aria-label': 'Regenerate summary', onClick: () => { s.controller?.stop(); renderStreaming(s); } }, [icon('refresh-cw', 16)]);

  const submit = async (verdict: 'up' | 'down'): Promise<void> => {
    up.classList.toggle('on', verdict === 'up');
    down.classList.toggle('on', verdict === 'down');
    await send({ type: 'feedback/submit', clusterId: s.cluster.id, target: 'summary', summaryType: s.type, verdict });
  };

  return el('div', { class: 'fb-row' }, [el('span', { class: 'fb-label' }, ['Was this summary useful?']), up, down, regen]);
}

function errorActions(s: Session): ErrorActions {
  return {
    onRetry: () => void start(s),
    onSwitchModel: () => navigate({ view: 'settings' }),
    onSwitchProvider: () => navigate({ view: 'settings' }),
    onUpdateKey: () => navigate({ view: 'settings' }),
    onTestKey: () => navigate({ view: 'settings' }),
    onOpenBilling: () => void openBilling(),
  };
}

async function openBilling(): Promise<void> {
  const res = await send({ type: 'settings/getProvider' });
  if (res.ok && res.value) {
    await send({ type: 'tabs/openSources', urls: [provider(res.value.provider).billingUrl] });
  }
}

function block(title: string, body: HTMLElement): HTMLElement {
  return el('div', { class: 'sum-block' }, [el('h4', {}, [title]), body]);
}

function skelBlock(title: string, lines: number): HTMLElement {
  const skel: HTMLElement[] = [];
  for (let i = 0; i < lines; i += 1) skel.push(skelLine(`${90 - i * 7}%`, '12px', i === lines - 1 ? '0' : '8px'));
  return el('div', { class: 'sum-block' }, [el('h4', {}, [title]), ...skel]);
}
