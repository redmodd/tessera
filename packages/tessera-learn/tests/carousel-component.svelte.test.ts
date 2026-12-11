// @vitest-environment jsdom
import { it, expect } from 'vitest';
import { flushSync } from 'svelte';
import CarouselToggle from './fixtures/carousel-toggle.svelte';
import { mountInBody } from './helpers/mount.js';

it('indexes slides by DOM position when a slide unmounts and mounts again', () => {
  const props = $state({ show: true });
  const { target } = mountInBody(CarouselToggle, { props });
  flushSync();

  props.show = false;
  flushSync();
  props.show = true;
  flushSync();

  const dots = [...target.querySelectorAll('[role="tab"]')];
  const slides = [...target.querySelectorAll('[role="tabpanel"]')];
  expect(dots).toHaveLength(3);
  expect(slides.map((s) => s.textContent)).toEqual(['A', 'B', 'C']);
  slides.forEach((slide, i) => {
    expect(slide.id).toBe(dots[i].getAttribute('aria-controls'));
    expect(slide.getAttribute('aria-labelledby')).toBe(dots[i].id);
  });
});
