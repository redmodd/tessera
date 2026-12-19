import { withGuidepup } from '@guidepup/playwright';
import { TESSERA_CLI } from '../e2e/global-setup.js';

const port = 5190;

// WebKit stands in for Safari, which is macOS-only. VoiceOver in Firefox
// misreads text fields and sometimes ignores clicks; NVDA covers Firefox.
const browsers =
  process.platform === 'darwin'
    ? (['chromium', 'webkit'] as const)
    : (['chromium', 'firefox'] as const);

// Runs NVDA on Windows and VoiceOver on macOS: see .github/workflows/screen-reader.yml.
export default withGuidepup({
  testDir: '.',
  outputDir: '../../test-results/screen-reader',
  timeout: 90000,
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  use: { baseURL: `http://localhost:${port}`, trace: 'retain-on-failure' },
  projects: browsers.map((browserName) => ({
    name: browserName,
    use: { browserName },
  })),
  webServer: {
    command: `node "${TESSERA_CLI}" export screen-reader && pnpm exec vite preview courses/screen-reader --port ${port} --strictPort`,
    cwd: '../fixtures',
    port,
    timeout: 60000,
  },
});
