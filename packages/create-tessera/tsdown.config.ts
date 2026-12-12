import { defineConfig } from 'tsdown';

export default defineConfig({
  entry: ['src/index.ts'],
  sourcemap: true,
  fixedExtension: false,
  banner: '#!/usr/bin/env node',
  // Lands in dist/course: npx runs the CLI without tessera-learn installed.
  copy: '../tessera-learn/templates/course',
});
