import { defineConfig } from 'tsdown';
import rootPkg from '../../package.json' with { type: 'json' };
import frameworkPkg from '../tessera-learn/package.json' with { type: 'json' };

const sveltePin = frameworkPkg.peerDependencies?.svelte;
if (typeof sveltePin !== 'string' || sveltePin.length === 0) {
  throw new Error(
    "Could not derive the Svelte pin from tessera-learn's peerDependencies.svelte.",
  );
}

const packageManager = rootPkg.packageManager;
if (typeof packageManager !== 'string' || packageManager.length === 0) {
  throw new Error(
    'Could not derive the pnpm pin from the root package.json packageManager field.',
  );
}

export default defineConfig({
  entry: ['src/index.ts'],
  sourcemap: true,
  fixedExtension: false,
  banner: '#!/usr/bin/env node',
  define: {
    __SVELTE_VERSION__: JSON.stringify(sveltePin),
    __PACKAGE_MANAGER__: JSON.stringify(packageManager),
  },
});
