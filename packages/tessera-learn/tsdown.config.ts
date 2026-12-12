import { defineConfig } from 'tsdown';

export default defineConfig({
  entry: ['src/plugin/index.ts', 'src/plugin/cli.ts'],
  // Shared chunks land here too, as deep as src/plugin: PACKAGE_ROOT relies on it.
  outDir: 'dist/plugin',
  sourcemap: true,
  fixedExtension: false,
  treeshake: { moduleSideEffects: [{ external: true, sideEffects: false }] },
});
