import { defineConfig } from 'tsdown';

export default defineConfig({
  entry: {
    'plugin/index': 'src/plugin/index.ts',
    'plugin/cli': 'src/plugin/cli.ts',
  },
  sourcemap: true,
  fixedExtension: false,
  treeshake: { moduleSideEffects: [{ external: true, sideEffects: false }] },
});
