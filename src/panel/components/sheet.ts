/**
 * Reusable bottom sheet: scrim, grab handle, title, arbitrary body.
 * Accessibility: role=dialog + aria-modal, Escape closes, clicking the scrim
 * closes, focus moves into the sheet on open and is restored on close.
 */

import { el } from '../lib/dom';
import { icon, type IconName } from '../lib/icons';
import { onLeave } from '../router';

export interface SheetHandle {
  readonly close: () => void;
}

export function openSheet(title: string, body: readonly HTMLElement[]): SheetHandle {
  const app = document.getElementById('app');
  if (!app) return { close: () => undefined };

  const previouslyFocused = document.activeElement;

  const sheet = el('div', { class: 'sheet', role: 'dialog', 'aria-label': title }, [
    el('div', { class: 'grab' }),
    el('h3', {}, [title]),
    ...body,
  ]);
  // aria-modal is not in our typed attr set; set directly.
  sheet.setAttribute('aria-modal', 'true');

  const scrim = el('div', { class: 'sheet-scrim' }, [sheet]);

  let closed = false;
  const close = (): void => {
    if (closed) return; // idempotent: may be called by Escape/scrim AND onLeave
    closed = true;
    document.removeEventListener('keydown', onKey, true);
    scrim.remove();
    if (previouslyFocused instanceof HTMLElement) previouslyFocused.focus();
  };
  // Navigating away while a sheet is open must tear it down; otherwise the
  // capture-phase document keydown listener (and the detached focus ref) leak.
  onLeave(close);

  // Keep Tab focus cycling within the sheet: an aria-modal dialog must not let
  // focus escape to the inert content behind the scrim.
  const trapTab = (e: KeyboardEvent): void => {
    const focusable = [
      ...sheet.querySelectorAll<HTMLElement>(
        'button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
      ),
    ].filter((n) => !n.hasAttribute('disabled'));
    if (focusable.length === 0) {
      e.preventDefault();
      return;
    }
    const first = focusable[0]!;
    const last = focusable[focusable.length - 1]!;
    const active = document.activeElement;
    if (!(active instanceof HTMLElement) || !sheet.contains(active)) {
      e.preventDefault();
      first.focus();
    } else if (e.shiftKey && active === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      close();
    } else if (e.key === 'Tab') {
      trapTab(e);
    }
  };

  scrim.addEventListener('click', (e) => {
    if (e.target === scrim) close();
  });
  document.addEventListener('keydown', onKey, true);

  app.appendChild(scrim);
  const firstFocusable = sheet.querySelector<HTMLElement>('button, [tabindex], input, select');
  firstFocusable?.focus();

  return { close };
}

/** A selectable option row for sheets (country / folder pickers). */
export function optRow(
  label: string,
  selected: boolean,
  onClick: () => void,
  leadingIcon?: IconName,
): HTMLButtonElement {
  return el('button', { class: selected ? 'opt-row sel' : 'opt-row', 'aria-selected': selected, onClick }, [
    leadingIcon ? icon(leadingIcon, 16) : null,
    el('span', { class: 'opt-label' }, [label]),
    selected ? el('span', { class: 'check' }, [icon('check', 16)]) : null,
  ]);
}
