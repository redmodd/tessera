import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { mergeConfig, type ConfigEnv, type InlineConfig } from 'vite';
import { tesseraPlugin } from './index.js';
import { dependencyScanPlugin } from './dependency-scan.js';
import {
  COURSE_RUNTIME_OVERRIDE,
  LAYOUT_OVERRIDE,
  QUIZ_OVERRIDE,
} from './override-plugin.js';
import type { StandardId } from '../runtime/standards.js';

// Base Vite config for every Tessera command (dev, export, a11y build).
// configFile:false disables Vite's own discovery — there is no vite.config.js —
// and tesseraPlugin() supplies the Svelte compiler, so this is the full plugin set.
//
// $shared points at the workspace-level design system, which lives outside the
// per-course Vite root, so it is wired here (where workspaceRoot is known) rather
// than next to $assets in the plugin. server.fs.allow must list workspaceRoot or
// the dev server's fs.strict gate refuses to serve $shared files.
//
// cacheDir is the course's own: Vite's default is the workspace's, where a
// second course's dev server deletes the packages the first one bundled.
//
// optimizeDeps.entries is set because Vite scans HTML files by default, and a
// course has none in dev. runDev clears it if a package can't be bundled.
export function buildInlineConfig(
  projectRoot: string,
  workspaceRoot: string,
  standardOverride?: StandardId,
): InlineConfig {
  return {
    root: projectRoot,
    configFile: false,
    cacheDir: 'node_modules/.vite',
    optimizeDeps: {
      entries: [
        'pages/**/*.svelte',
        LAYOUT_OVERRIDE.projectFile,
        QUIZ_OVERRIDE.projectFile,
        COURSE_RUNTIME_OVERRIDE.projectFile,
      ],
      // A tsconfig.json that can't be loaded would fail the scan.
      rolldownOptions: { plugins: [dependencyScanPlugin()], tsconfig: false },
    },
    plugins: [tesseraPlugin({ standardOverride })],
    resolve: { alias: { $shared: resolve(workspaceRoot, 'shared') } },
    server: { fs: { allow: [workspaceRoot] } },
  };
}

// Optional author-owned escape hatch, never scaffolded or reconciled. A *partial*
// Vite config the caller merges on top of buildInlineConfig(), so tesseraPlugin()
// stays wired in and the author only writes the delta.
async function loadUserConfig(
  projectRoot: string,
  env: ConfigEnv,
): Promise<InlineConfig | null> {
  const configPath = resolve(projectRoot, 'tessera.config.js');
  if (!existsSync(configPath)) return null;
  const mod = await import(pathToFileURL(configPath).href);
  const config = mod.default ?? mod;
  // mergeConfig throws on a function, so resolve Vite's callback form first.
  return (
    typeof config === 'function' ? await config(env) : config
  ) as InlineConfig;
}

export async function resolveTesseraConfig(
  projectRoot: string,
  workspaceRoot: string,
  env: ConfigEnv,
  standardOverride?: StandardId,
): Promise<InlineConfig> {
  const base = buildInlineConfig(projectRoot, workspaceRoot, standardOverride);
  const user = await loadUserConfig(projectRoot, env);
  return user ? mergeConfig(base, user) : base;
}
