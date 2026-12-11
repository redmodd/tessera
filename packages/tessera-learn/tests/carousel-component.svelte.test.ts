// @vitest-environment jsdom
import { describe, it, expect, onTestFinished } from 'vitest';
import { flushSync, tick } from 'svelte';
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
  const setItems = async (next: string[]) => {
    props.items = next;
    flushSync();
    await tick();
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
    ).toBe(`translateX(${-index * 100}%)`);
    return slides()[index].textContent;
  };
  return { dots, slides, setItems, select, shown };
}

it.each([
  {
    name: 'a slide unmounts and mounts again',
    steps: [
      ['A', 'C'],
      ['A', 'B', 'C'],
    ],
  },
  { name: 'keyed slides reorder', steps: [['C', 'A', 'B']] },
])('indexes slides by DOM position when $name', async ({ steps }) => {
  const { dots, slides, setItems, shown } = mountCarousel(['A', 'B', 'C']);
  for (const items of steps) await setItems(items);

  const items = steps.at(-1)!;
  expect(dots()).toHaveLength(items.length);
  expect(slides().map((slide) => slide.textContent)).toEqual(items);
  slides().forEach((slide, i) => {
    expect(slide.id).toBe(dots()[i].getAttribute('aria-controls'));
    expect(slide.getAttribute('aria-labelledby')).toBe(dots()[i].id);
  });
  expect(shown()).toBe('A');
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
    { before: ['A', 'B', 'C'], pick: 'B', after: ['X', 'Y', 'Z'], shows: 'Y' },
    {
      before: ['A', 'B', 'C', 'D'],
      pick: 'C',
      after: ['X', 'A', 'B', 'D'],
      shows: 'D',
    },
  ])(
    'with $pick selected, $before → $after shows $shows',
    async ({ before, pick, after, shows }) => {
      const { dots, setItems, select, shown } = mountCarousel(before);
      if (pick) select(pick);
      await setItems(after);

      expect(dots()).toHaveLength(after.length);
      expect(shown()).toBe(shows);
    },
  );

  it.each([
    {
      name: 'inside it',
      pick: 'B',
      after: ['A', 'C'],
      shows: 'C',
      focus: (_dot: HTMLElement, slide: HTMLElement) =>
        slide.appendChild(document.createElement('button')).focus(),
    },
    {
      name: 'on its dot',
      pick: 'C',
      after: ['A', 'B'],
      shows: 'B',
      focus: (dot: HTMLElement) => dot.focus(),
    },
  ])(
    'moves focus to the new dot when it unmounts with focus $name',
    async ({ pick, after, shows, focus }) => {
      const before = ['A', 'B', 'C'];
      const { dots, slides, setItems, select, shown } = mountCarousel(before);
      select(pick);
      const index = before.indexOf(pick);
      focus(dots()[index], slides()[index]);
      await setItems(after);

      expect(shown()).toBe(shows);
      expect(document.activeElement).toBe(dots()[after.indexOf(shows)]);
    },
  );

  it('leaves focus alone when the last slide unmounts with focus inside it', async () => {
    const errors: unknown[] = [];
    const onError = (e: ErrorEvent) => errors.push(e.error);
    window.addEventListener('error', onError);
    onTestFinished(() => window.removeEventListener('error', onError));
    const { dots, slides, setItems } = mountCarousel(['A']);
    slides()[0].appendChild(document.createElement('button')).focus();
    await setItems([]);

    expect(errors).toEqual([]);
    expect(dots()).toEqual([]);
    expect(document.activeElement).toBe(document.body);
  });

  it('leaves focus alone when it left the carousel before the slide unmounts', async () => {
    const { slides, setItems, select } = mountCarousel(['A', 'B', 'C']);
    select('B');
    slides()[1].appendChild(document.createElement('button')).focus();
    const outside = document.body.appendChild(document.createElement('button'));
    onTestFinished(() => outside.remove());
    outside.focus();
    outside.blur();
    await tick();
    await setItems(['A', 'C']);

    expect(document.activeElement).toBe(document.body);
  });
});
