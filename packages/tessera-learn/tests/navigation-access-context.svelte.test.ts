// @vitest-environment jsdom
// jsdom compiles Svelte's browser build; the server build never proxies $state.
import { describe, it, expect } from 'vitest';
import { NavigationState } from '../src/runtime/navigation.svelte.js';
import { ProgressState } from '../src/runtime/progress.svelte.js';
import type { AccessContext } from '../src/runtime/access.js';
import { createConfig, createManifest } from './helpers.js';

describe('NavigationState canAccess context', () => {
  it('passes plain manifest, page and config objects', () => {
    const manifest = createManifest(3);
    // App.svelte holds the config in $state so an LMS mastery score can update it.
    const config = $state(createConfig());
    const seen: AccessContext[] = [];
    const nav = new NavigationState(
      manifest,
      new ProgressState(manifest, config),
      config,
      {
        canAccess: (ctx) => {
          seen.push(ctx);
          return true;
        },
      },
    );

    expect(nav.canAccessIndex(1)).toBe(true);
    expect(seen.length).toBeGreaterThan(0);
    for (const ctx of seen) {
      expect(ctx.manifest).toBe(manifest);
      expect(ctx.page).toBe(manifest.pages[ctx.pageIndex]);
      expect(() => structuredClone(ctx.page)).not.toThrow();
      expect(() => structuredClone(ctx.config)).not.toThrow();
      expect(ctx.config).toEqual(createConfig());
    }
  });
});
