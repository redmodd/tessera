// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import {
  createConfig,
  createManifest,
  mountApp,
  stubAdapter,
} from './helpers.js';

const error = new Error('bad launch');

describe('a failed launch', () => {
  it.each([
    [
      'adapter init rejects',
      {
        adapter: stubAdapter({
          init: async () => {
            throw error;
          },
        }),
      },
    ],
    [
      'no LMS is found',
      {
        createAdapter: () => {
          throw error;
        },
      },
    ],
  ])(
    'replaces the course with the launch error and logs it when %s',
    async (_when, launch) => {
      const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
      await mountApp({
        config: createConfig(),
        manifest: createManifest(1),
        ...launch,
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
    },
  );
});
