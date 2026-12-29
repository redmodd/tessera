import { normalizePath, type Plugin } from 'vite';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { virtualModule } from './virtual-module.js';
import { PACKAGE_ROOT } from './package-root.js';
import { COURSE_RUNTIME_FILE, LAYOUT_FILE, QUIZ_FILE } from './manifest.js';
import type { BuildContext } from './build-context.js';

interface OverridePluginOptions {
  name: string;
  virtualId: string;
  courseFile: string;
  /** Package-relative built-in re-exported when the course file is absent; null export otherwise. */
  builtinFile?: string;
  /** Default-export the course file's module namespace, for files with named exports. */
  namespace?: boolean;
}

export const LAYOUT_OVERRIDE: OverridePluginOptions = {
  name: 'tessera:layout',
  virtualId: 'virtual:tessera-layout',
  courseFile: LAYOUT_FILE,
};

export const QUIZ_OVERRIDE: OverridePluginOptions = {
  name: 'tessera:quiz',
  virtualId: 'virtual:tessera-quiz',
  courseFile: QUIZ_FILE,
  builtinFile: 'src/components/Quiz.svelte',
};

export const COURSE_RUNTIME_OVERRIDE: OverridePluginOptions = {
  name: 'tessera:course-runtime',
  virtualId: 'virtual:tessera-course-runtime',
  courseFile: COURSE_RUNTIME_FILE,
  namespace: true,
};

/**
 * A virtual module that resolves to a course-root override file when present,
 * and to the built-in (or a null export) otherwise.
 */
export function createOverridePlugin(
  ctx: BuildContext,
  {
    name,
    virtualId,
    courseFile,
    builtinFile,
    namespace = false,
  }: OverridePluginOptions,
): Plugin {
  const fallback = builtinFile
    ? `export { default } from ${JSON.stringify(normalizePath(resolve(PACKAGE_ROOT, builtinFile)))};`
    : 'export default null;';

  return virtualModule(
    name,
    virtualId,
    () => {
      const filePath = resolve(ctx.root, courseFile);
      if (!existsSync(filePath)) return fallback;
      const path = JSON.stringify(normalizePath(filePath));
      return namespace
        ? `import * as mod from ${path};\nexport default mod;`
        : `export { default } from ${path};`;
    },
    // Only create/delete swaps override vs fallback; Svelte HMR does updates.
    (type, file) =>
      type !== 'update' &&
      file === normalizePath(resolve(ctx.root, courseFile)),
  );
}
