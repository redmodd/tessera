// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import {
  createConfig,
  createManifest,
  mountApp,
  stubAdapter,
} from './helpers.js';

describe('a failed launch', () => {
  it('replaces the course with the launch error and logs it', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    const error = new Error('bad launch');
    await mountApp({
      config: createConfig(),
      manifest: createManifest(1),
      adapter: stubAdapter({
        init: async () => {
          throw error;
        },
      }),
    });

    await vi.waitFor(() =>
      expect(document.querySelector('[role="alert"]')?.textContent).toContain(
        "This course couldn't start",
      ),
    );
    expect(document.querySelector('button, nav')).toBeNull();
    const details = document.querySelector('details');
    expect(details?.open).toBe(false);
    expect(details?.textContent).toContain('Error: bad launch');
    expect(logged).toHaveBeenCalledWith(expect.any(String), error);
  });
});
