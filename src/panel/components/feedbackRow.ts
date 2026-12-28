/** Thumbs up/down. A thumbs down asks why, because the reason changes later summaries. */

import { el, render, setText } from '../lib/dom';
import { icon } from '../lib/icons';
import { send } from '../lib/messaging';
import type { FeedbackReason, SummaryType } from '../../shared/contracts';

const REASONS: readonly { readonly id: FeedbackReason; readonly label: string }[] = [
  { id: 'too-long', label: 'Too long' },
  { id: 'missing-detail', label: 'Missing detail' },
  { id: 'inaccurate', label: 'Inaccurate' },
];

interface FeedbackSpec {
  readonly clusterId: string;
  readonly target: 'summary' | 'comparison';
  readonly summaryType?: SummaryType;
  readonly extra?: HTMLElement;
}

export function feedbackRow(spec: FeedbackSpec): HTMLElement {
  const label = el('span', { class: 'fb-label', 'aria-live': 'polite' }, [`Was this ${spec.target} useful?`]);
  const reasons = el('div', {});
  const rate = (verdict: 'up' | 'down', reason?: FeedbackReason): Promise<boolean> =>
    send({
      type: 'feedback/submit', clusterId: spec.clusterId, target: spec.target, verdict,
      ...(spec.summaryType ? { summaryType: spec.summaryType } : {}),
      ...(reason ? { reason } : {}),
    }).then((r) => r.ok);

  const vote = async (verdict: 'up' | 'down'): Promise<void> => {
    const saved = await rate(verdict);
    if (!saved) {
      setText(label, 'Could not save your rating. Try again.');
      return;
    }
    up.classList.toggle('on', verdict === 'up');
    down.classList.toggle('on', verdict === 'down');
    const asks = verdict === 'down' && spec.target === 'summary';
    setText(label, asks ? 'What was wrong?' : 'Saved on this device.');
    render(reasons, asks ? reasonChips() : null);
    if (asks) reasons.scrollIntoView({ block: 'nearest' });
  };

  const reasonChips = (): HTMLElement => el('div', { class: 'topics wrap', role: 'group', 'aria-label': 'What was wrong' },
    REASONS.map((r) => el('button', { class: 'topic-chip', onClick: () => void explain(r.id) }, [r.label])));

  const explain = async (reason: FeedbackReason): Promise<void> => {
    if (!await rate('down', reason)) {
      setText(label, 'Could not save your rating. Try again.');
      return;
    }
    render(reasons);
    const stats = await send({ type: 'feedback/stats' });
    setText(label, stats.ok && stats.value.adjustments.includes(reason)
      ? 'Saved. New summaries now take this into account.'
      : 'Saved. If you report this again, new summaries will adjust.');
  };

  const up = el('button', { class: 'fb-btn', 'aria-label': 'Useful', title: 'Useful', onClick: () => void vote('up') }, [icon('thumbs-up', 16)]);
  const down = el('button', { class: 'fb-btn', 'aria-label': 'Not useful', title: 'Not useful', onClick: () => void vote('down') }, [icon('thumbs-down', 16)]);
  return el('div', { class: 'fb' }, [el('div', { class: 'fb-row' }, [label, up, down, spec.extra ?? null]), reasons]);
}
