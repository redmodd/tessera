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
  const props = $state({ load: 1 });
  const { target } = mountInBody(LoadingBar, { props });
  flushSync();
  return {
    setLoad(load: number) {
      props.load = load;
      flushSync();
    },
    advance(ms: number) {
      vi.advanceTimersByTime(ms);
      flushSync();
    },
    bar: () => target.querySelector('.tessera-loading-bar'),
    message: () => target.querySelector('.tessera-loading-bar-message'),
    status: () => target.querySelector('[role="status"]'),
  };
}

describe('LoadingBar', () => {
  it('fills, then hides when the load finishes', () => {
    const { setLoad, advance, bar } = mountBar();
    advance(200);
    expect(bar()!.classList).toContain('appear');

    setLoad(0);
    expect(bar()!.classList).toContain('complete');
    advance(220);
    expect(bar()).toBeNull();
  });

  it('starts over when a load starts as the last one finishes', () => {
    const { setLoad, advance, bar, message } = mountBar();
    advance(6000);
    expect(message()).not.toBeNull();
    setLoad(0);
    advance(50);

    setLoad(2);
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
    const { setLoad, advance, bar } = mountBar();
    advance(100);
    setLoad(0);
    setLoad(2);

    advance(100);
    expect(bar()!.className).toBe('tessera-loading-bar');
  });

  it('starts over when another load replaces the one in progress', () => {
    const { setLoad, advance, bar, message } = mountBar();
    advance(6000);
    expect(message()).not.toBeNull();

    setLoad(2);
    expect(bar()).toBeNull();
    expect(message()).toBeNull();

    advance(4900);
    expect(bar()!.className).toBe('tessera-loading-bar appear');
    expect(message()).toBeNull();
    advance(100);
    expect(message()).not.toBeNull();
  });

  it('adds the slow message to a status region that is already there', () => {
    const { advance, status } = mountBar();
    const region = status();
    expect(region!.textContent).toBe('');

    advance(5000);
    expect(status()).toBe(region);
    expect(region!.textContent).toBe('Still loading…');
  });

  it('drops the slow message as soon as the load finishes', () => {
    const { setLoad, advance, bar, message } = mountBar();
    advance(6000);
    setLoad(0);
    expect(bar()!.classList).toContain('complete');
    expect(message()).toBeNull();
  });
});
