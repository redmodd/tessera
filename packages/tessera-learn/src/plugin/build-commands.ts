import { build, createServer } from 'vite';
import { errorMessage } from '../runtime/errors.js';
import { resolveTesseraConfig } from './inline-config.js';
import type { StandardId } from '../runtime/standards.js';

export async function runDev(
  projectRoot: string,
  workspaceRoot: string,
): Promise<number> {
  const config = await resolveTesseraConfig(projectRoot, workspaceRoot, {
    command: 'serve',
    mode: 'development',
  });
  const server = await createServer(config);
  const listening = server.listen();
  // Vite doesn't catch a package that fails to bundle at startup. Without the
  // scan it bundles each one when a page loads it, and catches the failure. One
  // in the author's optimizeDeps.include fails again, so that goes next.
  let restarted: Promise<unknown> = listening;
  let reported: unknown;
  process.on('unhandledRejection', async (error, promise) => {
    // Vite reads each package's exports before it bundles them.
    const { discovered = {} } =
      server.environments.client.depsOptimizer?.metadata ?? {};
    const reads = Object.values(discovered).map((dep) => dep.exportsData);
    // Vite reports this one itself when it bundles the package.
    if (reads.some((read) => read === promise)) return;
    const results = await Promise.allSettled(reads);
    // Vite can reject twice with the same error.
    if (error === reported) return;
    const message = errorMessage(error);
    const { entries, include } = config.optimizeDeps ?? {};
    const fromPackage =
      message.includes('Error during dependency optimization') ||
      results.some(
        (result) => result.status === 'rejected' && result.reason === error,
      );
    if (!fromPackage || !(entries?.length || include?.length)) {
      // Thrown here, it would come back as another unhandled rejection.
      process.nextTick(() => {
        throw error;
      });
      return;
    }
    reported = error;
    server.config.logger.error(message, { timestamp: true });
    config.optimizeDeps = {
      ...config.optimizeDeps,
      entries: [],
      include: entries?.length ? include : [],
    };
    restarted = restarted.then(() => server.restart());
  });
  await listening;
  server.printUrls();
  server.bindCLIShortcuts({
    print: true,
    customShortcuts: [
      { key: 'c', description: 'clear console', action: () => console.clear() },
    ],
  });
  // Never resolve: the CLI wrapper would process.exit and kill the server.
  return new Promise<number>(() => {});
}

export async function runBuild(
  projectRoot: string,
  workspaceRoot: string,
  standardOverride?: StandardId,
): Promise<number> {
  const config = await resolveTesseraConfig(
    projectRoot,
    workspaceRoot,
    { command: 'build', mode: 'production' },
    standardOverride,
  );
  await build(config);
  return 0;
}
