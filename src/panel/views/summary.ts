/**
 * AI summary. Short/Detailed/Key Facts tabs; streaming state (text fills the
 * first section behind a cursor, skeletons for later sections, Stop disconnects
 * the port); complete state with cost, actions and feedback; recovery cards for
 * every AppErrorCode; save sheet.
 */

import { el, render, setText } from '../lib/dom';
import { icon } from '../lib/icons';
import { backbar } from '../components/chrome';
import { nanoBanner } from '../components/nanoBanner';
import { errorCard, type ErrorActions } from '../components/errorCard';
import { skelLine } from '../components/skeletons';
import { openSaveSheet } from '../components/saveSheet';
import { feedbackRow } from '../components/feedbackRow';
import { openMuteSheet } from '../components/muteSheet';
import { markRead } from '../lib/reading';
import { SUMMARY_TABS, provider } from '../lib/catalog';
import { openSummaryStream, send, type StreamController } from '../lib/messaging';
import { navigate, navEpoch, onLeave, storyOrigin, type AppContext } from '../router';
import { renderSummarySections } from './summarySections';
import { copyButton, timelineSection } from './summaryExtras';
import { researchSection } from './research';
import { articleRows } from './sources';
import { outletCount, outletUnit } from '../../shared/coverage';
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
  const stopBtn = el('button', { class: 'stop-btn', 'aria-label': 'Stop generating', onClick: () => renderStopped(session) }, [icon('square', 16), el('span', {}, ['Stop'])]);
  const session: Session = { content, ctx, cluster, stopBtn, type, controller: undefined, partial: {} };

  // Any navigation away (nav rail, error-card → settings, back) must close the
  // stream port; otherwise the background keeps streaming and billing into a
  // detached DOM.
  onLeave(() => session.controller?.stop());

  markRead(cluster);
  render(root, bar(session), nanoBanner(ctx), content);
  void start(session);
}

/**
 * Top bar. The Stop control is passed in on every stream, including a regenerate
 * after completion, and disappears when the bar is replaced on done/error.
 */
function bar(s: Session, ...actions: readonly HTMLElement[]): HTMLElement {
  const origin = storyOrigin();
  return backbar(origin.label, () => { s.controller?.stop(); navigate(origin.route); }, { actions });
}

/** Swap the panel's top bar in place. */
function setHeader(next: HTMLElement): void {
  const head = document.getElementById('app')?.querySelector('header');
  if (head) head.replaceWith(next);
}

function header(s: Session): HTMLElement {
  return el('h2', { class: 'summary-title' }, [s.cluster.headline]);
}

function outletsLabel(s: Session): string {
  const n = outletCount(s.cluster);
  return `${n} ${outletUnit(n)}`;
}

/** Length tabs: WAI-ARIA tabs with manual activation (arrows move focus; Enter/click activates). */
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

async function start(s: Session): Promise<void> {
  if (!s.ctx.hasProvider) {
    // Without AI the story must still be fully readable: show its coverage first
    // and the setup prompt after it.
    setHeader(bar(s));
    render(
      s.content,
      header(s),
      el('div', { class: 'gen-meta' }, [outletsLabel(s)]),
      articleRows(s.cluster),
      hideRow(s),
      errorCard(
        { code: 'NO_KEY', message: 'Set up AI in Settings to get a summary of this story. Headlines and search work without it.' },
        { onUpdateKey: () => navigate({ view: 'settings' }) },
      ),
    );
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

/** `fresh` skips the saved result, so Redo really writes a new one. */
function renderStreaming(s: Session, fresh = false): void {
  s.partial = {};
  // (Re)mount the Stop control for this stream, so it reappears when
  // regenerating from a completed summary.
  setHeader(bar(s, s.stopBtn));
  const cursor = el('span', { class: 'cursor' });
  // Announce streamed text to assistive tech as it fills in.
  const whatHappenedP = el('p', { 'aria-live': 'polite' }, [cursor]);

  render(
    s.content,
    header(s),
    el('div', { class: 'gen-meta' }, [el('span', { class: 'gen-live' }, [`Reading ${outletsLabel(s)}…`])]),
    tabs(s),
    block('What happened', whatHappenedP),
    skelBlock('Key events', 3),
    skelBlock('Important quotes', 1),
  );

  s.controller = openSummaryStream(
    { type: 'stream/start', clusterId: s.cluster.id, summaryType: s.type, cluster: s.cluster, fresh },
    {
      onDelta: (section, text) => {
        // The background emits the FULL progressively-parsed "whatHappened" text
        // each time (not an increment), so replace: appending would duplicate.
        s.partial[section] = text;
        if (section === 'whatHappened') {
          whatHappenedP.replaceChildren(document.createTextNode(text), cursor);
        }
      },
      onDone: (summary) => renderComplete(s, summary),
      onError: (error) => {
        setHeader(bar(s));
        render(s.content, header(s), tabs(s), errorCard(error, errorActions(s)));
      },
    },
  );
}

/** User pressed Stop: keep whatever text arrived and offer a restart. */
function renderStopped(s: Session): void {
  s.controller?.stop();
  setHeader(bar(s));
  const text = s.partial.whatHappened;
  render(
    s.content,
    header(s),
    el('div', { class: 'gen-meta', role: 'status' }, [text ? 'Stopped. This summary is incomplete.' : 'Stopped before any text arrived.']),
    tabs(s),
    text ? block('What happened', el('p', {}, [text])) : null,
    el('div', { class: 'actions-row' }, [
      el('button', { class: 'act-btn primary', onClick: () => renderStreaming(s) }, ['Start again']),
      el('button', { class: 'act-btn', onClick: () => navigate({ view: 'sources', cluster: s.cluster }) }, [`Articles (${s.cluster.articles.length})`]),
    ]),
  );
}

function renderComplete(s: Session, summary: Summary): void {
  setHeader(bar(s, saveButton(s, summary)));
  const outlets = outletCount(s.cluster);

  render(
    s.content,
    header(s),
    genMeta(s, summary),
    tabs(s),
    renderSummarySections(summary),
    el('div', { class: 'actions-row', style: 'margin-bottom:16px;' }, [
      // One outlet leaves nothing to compare.
      outlets > 1
        ? el('button', { class: 'act-btn primary', onClick: () => navigate({ view: 'compare', cluster: s.cluster }) }, ['Compare outlets'])
        : null,
      el('button', { class: 'act-btn', onClick: () => navigate({ view: 'sources', cluster: s.cluster }) }, [`Articles (${s.cluster.articles.length})`]),
      copyButton(s.cluster, summary),
    ]),
    feedbackRow({ clusterId: s.cluster.id, target: 'summary', summaryType: s.type, extra: redoButton(s) }),
    researchSection(s.cluster),
    timelineSection(s.cluster),
    hideRow(s),
  );
}

function hideRow(s: Session): HTMLElement | null {
  // A page the reader opened is not part of the feed.
  if (s.cluster.articles.every((a) => a.sourceId === 'page')) return null;
  return el('div', { style: 'margin:16px 0;' }, [
    el('button', { class: 'act-btn wide', onClick: () => openMuteSheet(s.cluster) }, ['Hide an outlet or topic']),
  ]);
}

function saveButton(s: Session, summary: Summary): HTMLElement {
  const label = el('span', { 'aria-live': 'polite' }, ['Save']);
  return el('button', { class: 'bar-action', onClick: () =>
    void openSaveSheet((folderId) => ({
      kind: 'summary',
      id: `${s.cluster.id}:${s.type}`,
      folderId,
      savedAt: new Date().toISOString(),
      headline: s.cluster.headline,
      summary,
    }), () => setText(label, 'Saved')),
  }, [icon('bookmark', 16), label]);
}

function genMeta(s: Session, summary: Summary): HTMLElement {
  const parts = summary.cached
    ? [outletsLabel(s), 'Saved result, no cost']
    : [outletsLabel(s), summary.model, `${(summary.latencyMs / 1000).toFixed(1)}s`, `about $${summary.estCostUsd.toFixed(3)}`];
  return el('div', { class: 'gen-meta' }, parts.map((p) => el('span', {}, [p])));
}

function redoButton(s: Session): HTMLElement {
  const redo = el('button', { class: 'bar-action', onClick: () => { s.controller?.stop(); renderStreaming(s, true); } }, [icon('refresh-cw', 16), 'Redo']);
  redo.title = 'Write this summary again (a new AI request)';
  return redo;
}

function errorActions(s: Session): ErrorActions {
  const toSettings = (): void => navigate({ view: 'settings' });
  return {
    onRetry: () => void start(s),
    onSwitchModel: toSettings,
    onSwitchProvider: toSettings,
    onUpdateKey: toSettings,
    onTestKey: toSettings,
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
  for (let i = 0; i < lines; i += 1) skel.push(skelLine(`${90 - i * 7}%`, '16px', '8px'));
  return el('div', { class: 'sum-block' }, [el('h4', {}, [title]), ...skel]);
}
