// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import {
  createConfig,
  createManifest,
  flush,
  mountApp,
  navCtx,
  useFakeTimers,
} from './helpers.js';
import { recordingAdapter } from './helpers/session.svelte.js';

it('restarts the loading bar when the learner leaves a page still loading', async () => {
  useFakeTimers({ shouldAdvanceTime: true });
  let loads = 0;
  await mountApp({
    config: createConfig(),
    manifest: createManifest(3),
    adapter: recordingAdapter().adapter,
    loadPage: () =>
      loads++ === 0
        ? import('./fixtures/app-page.svelte')
        : new Promise(() => {}),
    loadLayout: () => import('./fixtures/mastery-layout.svelte'),
  });
  await vi.waitFor(() =>
    expect(document.body.textContent).toContain('Test page'),
  );

  navCtx().nav.goToPage(1);
  await flush();
  vi.advanceTimersByTime(6000);
  await flush();
  expect(document.body.textContent).toContain('Still loading…');

  navCtx().nav.goToPage(2);
  await flush();
  expect(document.body.textContent).not.toContain('Still loading…');
  expect(document.querySelector('.tessera-loading-bar')).toBeNull();
});
