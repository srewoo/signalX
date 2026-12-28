/** Settings controls: on/off switch and one-of-few segmented choice. */

import { el } from '../lib/dom';

export interface Switch {
  readonly node: HTMLButtonElement;
  readonly set: (on: boolean) => void;
}

/** `onToggle` decides the outcome; call `set` once the new state is real. */
export function switchControl(label: string, on: boolean, onToggle: (next: boolean) => void): Switch {
  const node = el('button', {
    class: 'switch',
    role: 'switch',
    'aria-label': label,
    onClick: () => onToggle(node.getAttribute('aria-checked') !== 'true'),
  });
  const set = (next: boolean): void => node.setAttribute('aria-checked', String(next));
  set(on);
  return { node, set };
}

export function prefRow(label: string, control: HTMLElement, hint?: string): HTMLElement {
  return el('div', { class: 'pref' }, [
    el('div', { class: 'pref-row' }, [label, control]),
    hint ? el('div', { class: 'hint' }, [hint]) : null,
  ]);
}

export function segmented<T extends string>(
  label: string,
  options: readonly { readonly value: T; readonly label: string }[],
  current: T,
  onChange: (value: T) => void,
): HTMLElement {
  const buttons = options.map((o) =>
    el('button', {
      class: o.value === current ? 'seg-btn on' : 'seg-btn',
      'aria-pressed': o.value === current,
      onClick: () => {
        if (o.value === current) return;
        current = o.value;
        buttons.forEach((b, i) => {
          const on = options[i]?.value === current;
          b.classList.toggle('on', on);
          b.setAttribute('aria-pressed', String(on));
        });
        onChange(o.value);
      },
    }, [o.label]),
  );
  return el('div', { class: 'seg', role: 'group', 'aria-label': label }, buttons);
}
