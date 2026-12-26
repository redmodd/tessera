import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { build } from 'vite';
import { buildInlineConfig } from '../src/plugin/inline-config.js';
import { tempDir, writeLessonPage } from './helpers.js';

const installed = vi.hoisted(() => ({ root: '' }));

vi.mock('../src/plugin/package-root.js', () => ({
  get PACKAGE_ROOT() {
    return installed.root;
  },
}));

const packageRoot = join(import.meta.dirname, '..');

describe('a course whose paths contain an apostrophe', () => {
  let workspace: string;
  let courseRoot: string;

  beforeEach(() => {
    workspace = join(realpathSync.native(tempDir()), "Derek's ws");
    courseRoot = join(workspace, 'courses', 'demo');
    const modules = join(workspace, 'node_modules');
    mkdirSync(join(courseRoot, 'styles'), { recursive: true });
    mkdirSync(modules);
    installed.root = join(modules, 'tessera-learn');
    symlinkSync(packageRoot, installed.root, 'junction');
    symlinkSync(
      join(packageRoot, 'node_modules', 'svelte'),
      join(modules, 'svelte'),
      'junction',
    );

    writeLessonPage(courseRoot);
    const files = {
      'course.config.js':
        "export default { title: 'Demo', language: 'en', export: { standard: 'web' } };",
      'layout.svelte': '<p>layout-marker</p>',
      'course.runtime.js': "export const canAccess = () => 'runtime-marker';",
      "styles/it's.css": '.style-marker { color: red; }',
    };
    for (const [name, content] of Object.entries(files)) {
      writeFileSync(join(courseRoot, name), content);
    }
  });

  it('builds with its overrides and stylesheet', async () => {
    await build({
      ...buildInlineConfig(courseRoot, workspace),
      logLevel: 'silent',
    });

    const assets = join(courseRoot, 'dist', 'tessera');
    const output = readdirSync(assets)
      .filter((file) => /\.(js|css)$/.test(file))
      .map((file) => readFileSync(join(assets, file), 'utf-8'))
      .join('\n');
    expect(output).toContain('layout-marker');
    expect(output).toContain('runtime-marker');
    expect(output).toContain('style-marker');
  });
});
