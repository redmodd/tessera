import { build, createServer } from 'vite';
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
  await server.listen();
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
    { standardOverride },
  );
  await build(config);
  return 0;
}
