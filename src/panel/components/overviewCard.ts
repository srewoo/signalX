/** AI overview card states (keyless, loading, result, error) for search and followed topics. */

import { el } from '../lib/dom';
import { errorCard } from './errorCard';
import { skelLine } from './skeletons';
import { navigate } from '../router';
import type { AppError } from '../../shared/contracts';

const DEFAULT_LABEL = 'AI overview';
const toSettings = (): void => navigate({ view: 'settings' });

/** Shown when no AI provider is configured. */
export function keylessOverviewCard(count: number): HTMLElement {
  const what = count > 0 ? (count === 1 ? 'this story' : `these ${count} stories`) : 'your results';
  return el('div', { class: 'card dashed' }, [
    el('p', {}, [`Set up AI in Settings to get one overview of ${what}.`]),
    el('button', { class: 'act-btn', onClick: toSettings }, ['Set up AI']),
  ]);
}

/** Skeleton lines while the model responds. */
export function overviewLoadingCard(label = DEFAULT_LABEL): HTMLElement {
  return el('div', { class: 'card' }, [
    el('div', { class: 'meta' }, [
      el('span', { class: 'src' }, [label]),
      el('span', { class: 'gen-live', role: 'status' }, ['Writing…']),
    ]),
    skelLine('96%', '16px', '8px'),
    skelLine('100%', '16px', '8px'),
    skelLine('60%', '16px', '0'),
  ]);
}

/** Completed overview: prose, then which model wrote it and what it cost. */
export function overviewResultCard(overview: string, model: string, estCostUsd: number, cached: boolean, label = DEFAULT_LABEL): HTMLElement {
  return el('div', { class: 'card' }, [
    el('div', { class: 'meta' }, [
      el('span', { class: 'src' }, [label]),
      el('span', {}, [cached ? 'Saved result, no cost' : `${model}, about $${estCostUsd.toFixed(3)}`]),
    ]),
    el('p', { class: 'overview-prose' }, [overview]),
  ]);
}

/**
 * Overview failure. The articles below stay visible: the overview is an extra,
 * never a blocker.
 */
export function overviewErrorCard(error: AppError, onRetry: () => void): HTMLElement {
  return errorCard(error, {
    onRetry,
    onUpdateKey: toSettings,
    onTestKey: toSettings,
    onSwitchModel: toSettings,
    onSwitchProvider: toSettings,
  });
}
