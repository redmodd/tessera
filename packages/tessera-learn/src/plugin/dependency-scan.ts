import { readFileSync } from 'node:fs';
import { transformWithOxc, type ResolvedConfig, type Rollup } from 'vite';
import { moduleRequests } from './ast.js';

const REQUESTS = '?tessera-scan.ts';
const JSX_RUNTIME = /\/jsx-(?:dev-)?runtime$/;

/**
 * Gives Vite's dependency scan the imports of a parsed component. The scan's
 * own reader finds scripts by regex, so it also runs a `<script>` a page only
 * shows as text.
 *
 * JSX is compiled as the dev server does it, to find the runtime the course's
 * config names. A course whose own plugin compiles JSX may name none, so a
 * runtime that isn't installed is skipped.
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
    async resolveId(id, importer) {
      if (!scanning) return null;
      if (id.endsWith(REQUESTS)) return id;
      if (!JSX_RUNTIME.test(id)) return null;
      const installed = await config().createResolver()(id, importer);
      return installed ? null : { id, external: true };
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
        // With `jsx: 'preserve'` the code still holds JSX.
        return { code, moduleType: 'jsx' };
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
