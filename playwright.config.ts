import { defineConfig, type Project } from '@playwright/test';
import { TESSERA_CLI } from './tests/e2e/global-setup.js';
import customLayout from './tests/fixtures/courses/custom-layout/tessera.config.js';
import customQuiz from './tests/fixtures/courses/custom-quiz/tessera.config.js';
import free from './tests/fixtures/courses/free/tessera.config.js';
import sequential from './tests/fixtures/courses/sequential/tessera.config.js';

const PORTS = {
  free: free.server.port,
  sequential: sequential.server.port,
  'custom-layout': customLayout.server.port,
  'custom-quiz': customQuiz.server.port,
};

// Each course's tessera.config.js sets its port and its own cacheDir: by
// default the servers would share the workspace's.
const devServer = (course: keyof typeof PORTS) => ({
  command: `node "${TESSERA_CLI}" dev ${course}`,
  cwd: 'tests/fixtures',
  port: PORTS[course],
  reuseExistingServer: !process.env.CI,
  timeout: 20000,
});

const mobileProject = (name: string, browserName: Browser): Project => ({
  name,
  // The projects before this one have already started the free server.
  webServer: { ...devServer('free'), reuseExistingServer: true },
  use: { browserName, viewport: { width: 375, height: 667 }, hasTouch: true },
  testMatch: /mobile\.spec\.ts$/,
});

const BROWSERS = ['chromium', 'firefox', 'webkit'] as const;
type Browser = (typeof BROWSERS)[number];
type CrossBrowser = Exclude<Browser, 'chromium'>;

// Firefox and WebKit run only the specs where browsers differ.
const browser = process.env.E2E_BROWSER || 'chromium';
if (!(BROWSERS as readonly string[]).includes(browser)) {
  throw new Error(
    `E2E_BROWSER must be ${BROWSERS.join(', ')}, got "${browser}"`,
  );
}
const crossBrowser =
  browser === 'chromium' ? undefined : (browser as CrossBrowser);

const crossBrowserProjects = (browserName: CrossBrowser): Project[] => [
  {
    name: browserName,
    webServer: devServer('free'),
    use: { browserName },
    testMatch: /\/(navigation|components|quiz)\.spec\.ts$/,
  },
  // WebKit is the closest engine to iOS Safari.
  ...(browserName === 'webkit'
    ? [mobileProject('mobile-webkit', browserName)]
    : []),
];

const chromiumProjects: Project[] = [
  {
    name: 'free-mode',
    webServer: devServer('free'),
    use: { browserName: 'chromium' },
    testIgnore: [
      /sequential\.spec\.ts$/,
      /mobile\.spec\.ts$/,
      /lms-roundtrip\.spec\.ts$/,
      /export\.spec\.ts$/,
      /layout-override\.spec\.ts$/,
      /custom-quiz\.spec\.ts$/,
      /a11y-audit\.spec\.ts$/,
      /lms-variants\.spec\.ts$/,
      /standalone-retry\.spec\.ts$/,
    ],
  },
  {
    name: 'custom-layout',
    webServer: devServer('custom-layout'),
    use: { browserName: 'chromium' },
    testMatch: /layout-override\.spec\.ts$/,
  },
  {
    name: 'custom-quiz',
    webServer: devServer('custom-quiz'),
    use: { browserName: 'chromium' },
    testMatch: /custom-quiz\.spec\.ts$/,
  },
  {
    name: 'sequential-mode',
    webServer: devServer('sequential'),
    use: { browserName: 'chromium' },
    testMatch: /sequential\.spec\.ts$/,
  },
  mobileProject('mobile', 'chromium'),
  {
    name: 'export',
    use: { browserName: 'chromium' },
    testMatch: /export\.spec\.ts$/,
  },
  {
    name: 'lms',
    use: { browserName: 'chromium' },
    testMatch: /lms-roundtrip\.spec\.ts$/,
  },
  {
    name: 'lms-variants',
    use: { browserName: 'chromium' },
    testMatch: /(lms-variants|standalone-retry)\.spec\.ts$/,
  },
  {
    name: 'a11y-audit',
    use: { browserName: 'chromium' },
    testMatch: /a11y-audit\.spec\.ts$/,
  },
];

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 30000,
  retries: process.env.CI ? 1 : 0,
  failOnFlakyTests: !!process.env.CI,
  reporter: process.env.CI ? 'dot' : 'list',
  // Pre-builds every fixture variant in global-setup.ts's FIXTURES map into
  // tests/fixtures/.e2e-variants/{fixture}/{standard} so specs read pre-built dist/
  // output instead of mutating the source fixtures and rebuilding mid-suite.
  // The cross-browser projects use only the free dev server.
  globalSetup: crossBrowser ? undefined : './tests/e2e/global-setup.ts',
  use: {
    trace: 'retain-on-failure',
  },
  // Each test file gets its own BrowserContext, so localStorage and per-test
  // state are isolated. GitHub-hosted ubuntu runners have 4 cores; cap workers
  // there. Drop back if flakiness or OOMs appear.
  fullyParallel: true,
  workers: process.env.CI ? 4 : undefined,
  projects: crossBrowser
    ? crossBrowserProjects(crossBrowser)
    : chromiumProjects,
});
