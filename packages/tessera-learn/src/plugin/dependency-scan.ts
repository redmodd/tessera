import { readFileSync } from 'node:fs';
import type { Rollup } from 'vite';
import { moduleRequests } from './ast.js';

const REQUESTS = '?tessera-scan.ts';

/**
 * Gives Vite's dependency scan the imports of a parsed component. The scan's
 * own reader finds scripts by regex, so it also runs a `<script>` a page only
 * shows as text.
 */
export function dependencyScanPlugin(): Rollup.Plugin {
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
    load(id) {
      if (!scanning) return null;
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
