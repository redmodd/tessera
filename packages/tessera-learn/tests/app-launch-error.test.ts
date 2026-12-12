// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import type { BaseAdapter } from '../src/runtime/adapters/base.js';
import {
  createConfig,
  createManifest,
  mountApp,
  stubAdapter,
  useFakeTimers,
} from './helpers.js';

const mountWithInit = (init: BaseAdapter['init']) =>
  mountApp({
    config: createConfig({ resume: 'auto' }),
    manifest: createManifest(2),
    adapter: stubAdapter({ init }),
  });

function expectLaunchError(message: string) {
  expect(document.querySelector('[role="alert"]')?.textContent).toContain(
    "This course couldn't start",
  );
  expect(document.body.textContent).not.toContain('This page failed to load');
  expect(document.querySelector('button, nav')).toBeNull();
  const details = document.querySelector('details');
  expect(details?.open).toBe(false);
  expect(details?.textContent).toContain(message);
}

describe('a failed launch', () => {
  it('replaces the course with the launch error and logs it', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    const error = new Error('bad launch');
    await mountWithInit(async () => {
      throw error;
    });

    await vi.waitFor(() => expectLaunchError('bad launch'));
    expect(logged).toHaveBeenCalledWith(expect.any(String), error);
  });

  it('shows the launch error when init never resolves', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    useFakeTimers();
    await mountWithInit(() => new Promise(() => {}));
    expect(document.querySelector('[role="alert"]')).toBeNull();

    await vi.advanceTimersByTimeAsync(20_000);
    expectLaunchError('adapter init timed out');
  });
});
