/** Settings control for a short list of names: add with a field, remove with a button. */

import { el, render, setText } from '../lib/dom';
import { icon } from '../lib/icons';

export interface ListEditorSpec {
  readonly label: string;
  readonly hint: string;
  readonly placeholder: string;
  readonly empty: string;
  readonly items: readonly string[];
  readonly max: number;
  /** Returns the stored list, or null when saving failed. */
  readonly save: (items: readonly string[]) => Promise<readonly string[] | null>;
}

export interface ListEditor {
  readonly node: HTMLElement;
  readonly suggest: (names: readonly string[]) => void;
}

const MAX_LENGTH = 80;

/** Why a name cannot be added, or null when it can. */
export function addProblem(value: string, items: readonly string[], max: number): string | null {
  if (items.some((i) => i.toLowerCase() === value.toLowerCase())) return `"${value}" is already in the list.`;
  return items.length >= max ? `The list holds ${max}. Remove one first.` : null;
}

function listRow(item: string, onRemove: () => void): HTMLElement {
  return el('div', { class: 'pref-row' }, [
    el('span', { class: 'list-name' }, [item]),
    el('button', { class: 'row-remove', 'aria-label': `Remove ${item}`, title: 'Remove', onClick: onRemove }, [icon('trash', 16)]),
  ]);
}

function nameInput(placeholder: string, listId: string): HTMLInputElement {
  const input = el('input', { class: 'input', type: 'text', placeholder, 'aria-label': placeholder });
  input.maxLength = MAX_LENGTH;
  input.setAttribute('list', listId);
  return input;
}

export function listEditor(spec: ListEditorSpec): ListEditor {
  let items = spec.items;
  const id = `list-${spec.label.toLowerCase().replace(/\W+/g, '-')}`;
  const options = el('datalist', { id });
  const list = el('div', {});
  const status = el('div', { class: 'hint', 'aria-live': 'polite' });
  const input = nameInput(spec.placeholder, id);

  const store = async (next: readonly string[], done: string): Promise<boolean> => {
    const saved = await spec.save(next);
    if (!saved) {
      setText(status, 'Could not save that. Try again.');
      return false;
    }
    items = saved;
    setText(status, done);
    paint();
    return true;
  };

  const add = async (): Promise<void> => {
    const value = input.value.trim();
    if (!value) return;
    const problem = addProblem(value, items, spec.max);
    if (problem) setText(status, problem);
    else if (await store([...items, value], `Added "${value}".`)) input.value = '';
  };

  const row = (item: string): HTMLElement => listRow(item, () => {
    void store(items.filter((i) => i !== item), `Removed "${item}".`).then(() => input.focus());
  });

  function paint(): void {
    render(list, ...(items.length > 0 ? items.map(row) : [el('div', { class: 'hint' }, [spec.empty])]));
  }

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') void add();
  });
  paint();
  const node = el('div', { class: 'field' }, [
    el('label', {}, [spec.label]),
    el('div', { class: 'hint' }, [spec.hint]),
    list,
    el('div', { class: 'add-row' }, [input, el('button', { class: 'act-btn', 'aria-label': `Add to ${spec.label.toLowerCase()}`, onClick: () => void add() }, ['Add'])]),
    options,
    status,
  ]);
  return { node, suggest: (names) => render(options, ...names.map((n) => el('option', { value: n }))) };
}
