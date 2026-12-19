import { readFileSync } from 'node:fs';
import { transformWithOxc, type ResolvedConfig, type Rollup } from 'vite';
import { moduleRequests } from './ast.js';

const REQUESTS = '?tessera-scan.ts';

/**
 * Gives Vite's dependency scan the imports of a parsed component. The scan's
 * own reader finds scripts by regex, so it also runs a `<script>` a page only
 * shows as text.
 *
 * JSX is compiled as the dev server does it, to find the runtime the course's
 * config names.
 */
export function dependencyScanPlugin(
  config: () => ResolvedConfig,
): Rollup.Plugin {
  let scanning = false;
  return {
    name: 'tessera:dependency-scan',
    // Vite runs the same plugins when it bundles the packages it found, where
    // a library's components must compile.
    options({ plugins }) {
      scanning = [plugins]
        .flat()
        .some(
          (plugin) =>
            plugin &&
            'name' in plugin &&
            plugin.name === 'vite:dep-scan:resolve',
        );
    },
    resolveId(id) {
      return scanning && id.endsWith(REQUESTS) ? id : null;
    },
    async load(id) {
      if (!scanning) return null;
      if (/\.[jt]sx$/.test(id)) {
        const { oxc } = config();
        const { code } = await transformWithOxc(
          readFileSync(id, 'utf-8'),
          id,
          oxc ? { jsx: oxc.jsx } : undefined,
        );
        return { code, moduleType: 'js' };
      }
      // Vite expands import.meta.glob only in a file with a script extension.
      if (id.endsWith('.svelte'))
        return {
          code: `import ${JSON.stringify(id + REQUESTS)};`,
          moduleType: 'js',
        };
      if (!id.endsWith(REQUESTS)) return null;
      const source = readFileSync(id.slice(0, -REQUESTS.length), 'utf-8');
      return { code: moduleRequests(source), moduleType: 'ts' };
    },
  };
}
