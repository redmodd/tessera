import type { Plugin, ResolvedConfig } from 'vite';
import {
  tesseraPlugin,
  type TesseraPluginOptions,
} from '../../src/plugin/index.js';
import { BuildContext } from '../../src/plugin/build-context.js';

export type Command = ResolvedConfig['command'];

export function resolvedConfig(
  root: string,
  command: Command,
  outDir = 'dist',
): ResolvedConfig {
  return { root, command, build: { outDir } } as ResolvedConfig;
}

export function resolvedContext(
  root: string,
  command: Command = 'serve',
): BuildContext {
  const ctx = new BuildContext();
  ctx.configure(resolvedConfig(root, command));
  return ctx;
}

export function resolvedPlugins(
  root: string,
  command: Command = 'serve',
  options?: TesseraPluginOptions,
): (name: string) => Plugin {
  const plugins = tesseraPlugin(options) as Plugin[];
  const get = (name: string) => {
    const plugin = plugins.find((p) => p.name === name);
    if (!plugin) throw new Error(`plugin ${name} not found`);
    return plugin;
  };
  const context = get('tessera:context');
  (context.configResolved as any).call(context, resolvedConfig(root, command));
  return get;
}

export function loadModule(
  plugin: Plugin,
  addWatchFile = (_file: string) => {},
): string {
  return (plugin.load as any).handler.call({ addWatchFile });
}
