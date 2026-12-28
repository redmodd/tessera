// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { flushSync } from 'svelte';
import Sorting from '../src/components/Sorting.svelte';
import { mountQuestion } from './helpers/mount.js';

function mountSorting() {
  const { target } = mountQuestion(Sorting, {
    question: 'Sort these',
    items: ['Apple', 'Pear'],
    targets: ['Fruit'],
    correct: [0, 0],
  });
  return {
    card: target.querySelector('.tessera-sorting-card')!,
    dropTarget: target.querySelector('.tessera-sorting-target')!,
    placed: () => target.querySelectorAll('.tessera-sorting-placed-item'),
  };
}

// jsdom has no DragEvent or DataTransfer.
function fire(el: Element, type: string) {
  const e = Object.assign(
    new Event(type, { bubbles: true, cancelable: true }),
    { dataTransfer: { dropEffect: '' } },
  );
  el.dispatchEvent(e);
  flushSync();
  return e;
}

describe('Sorting drag and drop', () => {
  it("places the question's own card, one per drag", () => {
    const { card, dropTarget, placed } = mountSorting();
    fire(card, 'dragstart');
    const over = fire(dropTarget, 'dragover');
    expect(over.defaultPrevented).toBe(true);
    expect(over.dataTransfer.dropEffect).toBe('move');
    expect(dropTarget.classList).toContain('drag-over');
    fire(dropTarget, 'drop');
    expect(placed()).toHaveLength(1);
    expect(dropTarget.classList).not.toContain('drag-over');

    fire(dropTarget, 'drop');
    expect(placed()).toHaveLength(1);
  });

  it.each([
    ['text or a file', () => {}],
    [
      "another question's card",
      () => {
        fire(mountSorting().card, 'dragstart');
      },
    ],
    [
      'anything after its own drag was cancelled',
      (card: Element) => {
        fire(card, 'dragstart');
        fire(card, 'dragend');
      },
    ],
  ])('refuses %s', (_, startDrag) => {
    const { card, dropTarget, placed } = mountSorting();
    startDrag(card);
    const over = fire(dropTarget, 'dragover');
    expect(over.defaultPrevented).toBe(true);
    expect(over.dataTransfer.dropEffect).toBe('none');
    expect(dropTarget.classList).not.toContain('drag-over');
    expect(fire(dropTarget, 'drop').defaultPrevented).toBe(true);
    expect(placed()).toHaveLength(0);
  });
});
