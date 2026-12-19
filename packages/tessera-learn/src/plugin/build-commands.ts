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
  // scan it bundles each one when a page loads it, and catches the failure.
  process.once('unhandledRejection', (error) => {
    const message = errorMessage(error);
    if (!message.includes('Error during dependency optimization')) throw error;
    server.config.logger.error(message, { timestamp: true });
    config.optimizeDeps = { ...config.optimizeDeps, entries: [] };
    void listening.then(() => server.restart());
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
