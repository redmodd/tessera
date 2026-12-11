// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { flushSync } from 'svelte';
import { NavigationState } from '../src/runtime/navigation.svelte.js';
import { ProgressState } from '../src/runtime/progress.svelte.js';
import { createConfig, createManifest } from './helpers.js';

describe('NavigationState lock reactivity', () => {
  it('re-runs canAccessIndex readers only when a lock changes', () => {
    const manifest = createManifest(3);
    const config = createConfig();
    const progress = new ProgressState(manifest, config);
    const nav = new NavigationState(manifest, progress, config, {
      canAccess: ({ pageIndex, progress }) =>
        pageIndex !== 2 || progress.visitedPages.has(1),
    });

    const seen: boolean[] = [];
    const cleanup = $effect.root(() => {
      $effect(() => {
        seen.push(nav.canAccessIndex(2));
      });
    });
    flushSync();

    progress.markVisited(0);
    flushSync();
    expect(seen).toEqual([false]);

    progress.markVisited(1);
    flushSync();
    expect(seen).toEqual([false, true]);

    cleanup();
  });

  it('re-locks when the passing score changes', () => {
    const manifest = createManifest(2);
    const config = $state(createConfig());
    const nav = new NavigationState(
      manifest,
      new ProgressState(manifest, config),
      config,
      { canAccess: ({ config }) => config.scoring.passingScore < 80 },
    );

    expect(nav.canAccessIndex(1)).toBe(true);
    config.scoring.passingScore = 90;
    expect(nav.canAccessIndex(1)).toBe(false);
  });
});
