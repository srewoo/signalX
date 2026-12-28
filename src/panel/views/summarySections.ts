/**
 * Renders SummarySections for the complete state. Key Facts uses a numbered
 * list; short/detailed use the four narrative blocks. All content is LLM
 * output, inserted only as text.
 */

import { el } from '../lib/dom';
import { cited } from '../components/cited';
import { bigNumber } from '../components/leadStory';
import type { Summary } from '../../shared/contracts';
import { PROFILE_SECTIONS } from '../lib/catalog';

export function renderSummarySections(summary: Summary): HTMLElement {
  const body = summary.type === 'keyfacts' ? keyFactsBlock(summary) : narrativeBlocks(summary);
  return el('div', {}, [importanceLine(summary), body]);
}

/** Importance score with its reason; omitted when the model returned no score. */
function importanceLine(summary: Summary): HTMLElement | null {
  const { importance, importanceReason } = summary.sections;
  if (importance === undefined) return null;
  return el('div', { class: 'importance' }, [
    bigNumber(String(importance), '/10'),
    el('p', {}, [el('strong', {}, ['Importance, rated by AI']), importanceReason ?? '']),
  ]);
}

function keyFactsBlock(summary: Summary): HTMLElement {
  const facts = summary.sections.keyFacts ?? [];
  if (facts.length === 0) {
    return el('div', { class: 'sum-block' }, [el('p', { class: 'hint' }, ['The AI found no key facts in this story. Try the Short or Detailed summary.'])]);
  }
  const rows = facts.map((fact, i) =>
    el('div', { class: 'kf-row' }, [el('span', { class: 'keyfact-num' }, [String(i + 1)]), el('span', {}, cited(fact, summary.sources))]),
  );
  return el('div', { class: 'sum-block' }, rows);
}

function narrativeBlocks(summary: Summary): HTMLElement {
  const { whatHappened, keyEvents, importantQuotes, whatHappensNext } = summary.sections;
  const labels = PROFILE_SECTIONS[summary.profile ?? 'general'];
  const blocks: HTMLElement[] = [];

  if (whatHappened) blocks.push(textBlock(labels.what, whatHappened, summary));
  if (keyEvents.length > 0) {
    blocks.push(el('div', { class: 'sum-block' }, [
      el('h4', {}, [labels.events]),
      el('ul', {}, keyEvents.map((e) => el('li', {}, cited(e, summary.sources)))),
    ]));
  }
  if (importantQuotes.length > 0) {
    blocks.push(el('div', { class: 'sum-block' }, [
      el('h4', {}, ['Important quotes']),
      ...importantQuotes.map((q) => el('blockquote', { class: 'quote' }, [el('p', {}, cited(q, summary.sources))])),
    ]));
  }
  if (whatHappensNext) blocks.push(textBlock(labels.next, whatHappensNext, summary));

  return el('div', {}, blocks);
}

function textBlock(title: string, body: string, summary: Summary): HTMLElement {
  return el('div', { class: 'sum-block' }, [el('h4', {}, [title]), el('p', {}, cited(body, summary.sources))]);
}
