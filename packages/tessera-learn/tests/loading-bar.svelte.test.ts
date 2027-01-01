// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushSync } from 'svelte';
import LoadingBar from '../src/runtime/LoadingBar.svelte';
import { mountInBody } from './helpers/mount.js';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

function mountBar() {
  const props = $state({ active: true });
  const { target } = mountInBody(LoadingBar, { props });
  flushSync();
  return {
    setActive(active: boolean) {
      props.active = active;
      flushSync();
    },
    advance(ms: number) {
      vi.advanceTimersByTime(ms);
      flushSync();
    },
    bar: () => target.querySelector('.tessera-loading-bar'),
    message: () => target.querySelector('.tessera-loading-bar-message'),
  };
}

describe('LoadingBar', () => {
  it('fills, then hides when the load finishes', () => {
    const { setActive, advance, bar } = mountBar();
    advance(200);
    expect(bar()!.classList).toContain('appear');

    setActive(false);
    expect(bar()!.classList).toContain('complete');
    advance(220);
    expect(bar()).toBeNull();
  });

  it('starts over when a load starts as the last one finishes', () => {
    const { setActive, advance, bar, message } = mountBar();
    advance(6000);
    expect(message()).not.toBeNull();
    setActive(false);
    advance(50);

    setActive(true);
    expect(bar()).toBeNull();
    expect(message()).toBeNull();

    advance(100);
    expect(bar()!.className).toBe('tessera-loading-bar');
    advance(100);
    expect(bar()!.className).toBe('tessera-loading-bar appear');
    advance(4700);
    expect(message()).toBeNull();
    advance(100);
    expect(message()).not.toBeNull();
  });

  it('starts empty when the last load finished before its first frame', () => {
    const { setActive, advance, bar } = mountBar();
    advance(100);
    setActive(false);
    setActive(true);

    advance(100);
    expect(bar()!.className).toBe('tessera-loading-bar');
  });
});
