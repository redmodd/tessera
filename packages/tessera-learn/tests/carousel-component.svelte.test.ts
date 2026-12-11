// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { flushSync } from 'svelte';
import CarouselSlides from './fixtures/carousel-slides.svelte';
import { mountInBody } from './helpers/mount.js';

function mountCarousel(items: string[]) {
  const props = $state({ items });
  const { target } = mountInBody(CarouselSlides, { props });
  flushSync();
  const dots = () => [...target.querySelectorAll<HTMLElement>('[role="tab"]')];
  const slides = () => [
    ...target.querySelectorAll<HTMLElement>('[role="tabpanel"]'),
  ];
  const setItems = (next: string[]) => {
    props.items = next;
    flushSync();
  };
  const select = (item: string) => {
    dots()[props.items.indexOf(item)].click();
    flushSync();
  };
  const shown = () => {
    const index = dots().findIndex(
      (dot) => dot.getAttribute('aria-selected') === 'true',
    );
    expect(dots().filter((dot) => dot.tabIndex === 0)).toEqual([dots()[index]]);
    expect(slides().filter((slide) => !slide.inert)).toEqual([slides()[index]]);
    expect(
      target.querySelector<HTMLElement>('.tessera-carousel-track')!.style
        .transform,
    ).toBe(`translateX(-${index * 100}%)`);
    return slides()[index].textContent;
  };
  return { dots, slides, setItems, select, shown };
}

it('indexes slides by DOM position when a slide unmounts and mounts again', () => {
  const { dots, slides, setItems } = mountCarousel(['A', 'B', 'C']);
  setItems(['A', 'C']);
  setItems(['A', 'B', 'C']);

  expect(dots()).toHaveLength(3);
  expect(slides().map((slide) => slide.textContent)).toEqual(['A', 'B', 'C']);
  slides().forEach((slide, i) => {
    expect(slide.id).toBe(dots()[i].getAttribute('aria-controls'));
    expect(slide.getAttribute('aria-labelledby')).toBe(dots()[i].id);
  });
});

describe('the selected slide', () => {
  it.each([
    { before: ['A', 'B'], pick: null, after: ['X', 'A', 'B'], shows: 'A' },
    { before: ['A', 'B', 'C'], pick: 'C', after: ['A', 'C'], shows: 'C' },
    { before: ['A', 'B'], pick: 'B', after: ['X', 'A', 'B'], shows: 'B' },
    { before: ['A', 'B', 'C', 'D'], pick: 'D', after: ['A', 'D'], shows: 'D' },
    { before: ['A', 'B', 'C'], pick: 'B', after: ['A', 'C'], shows: 'C' },
    { before: ['A', 'B', 'C'], pick: 'C', after: ['A', 'B'], shows: 'B' },
    { before: ['A', 'B', 'C'], pick: 'B', after: ['A', 'X', 'C'], shows: 'X' },
  ])(
    'with $pick selected, $before → $after shows $shows',
    ({ before, pick, after, shows }) => {
      const { dots, setItems, select, shown } = mountCarousel(before);
      if (pick) select(pick);
      setItems(after);

      expect(dots()).toHaveLength(after.length);
      expect(shown()).toBe(shows);
    },
  );
});
