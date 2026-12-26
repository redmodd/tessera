import { describe, it, expect, beforeEach } from 'vitest';
import {
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { build, createServer } from 'vite';
import { buildInlineConfig } from '../src/plugin/inline-config.js';
import { PACKAGE_ROOT } from '../src/plugin/package-root.js';
import { tempDir, writeLessonPage } from './helpers.js';

describe('a course whose paths contain an apostrophe', () => {
  let workspace: string;
  let courseRoot: string;

  beforeEach(() => {
    workspace = join(realpathSync.native(tempDir()), "Derek's ws");
    courseRoot = join(workspace, 'courses', 'demo');
    const modules = join(workspace, 'node_modules');
    mkdirSync(join(courseRoot, 'styles'), { recursive: true });
    mkdirSync(modules);
    symlinkSync(PACKAGE_ROOT, join(modules, 'tessera-learn'), 'junction');
    symlinkSync(
      realpathSync(join(PACKAGE_ROOT, 'node_modules', 'svelte')),
      join(modules, 'svelte'),
      'junction',
    );

    writeLessonPage(courseRoot);
    const files = {
      'course.config.js':
        "export default { title: 'Demo', language: 'en', export: { standard: 'web' } };",
      'layout.svelte': '<p>layout-marker</p>',
      'quiz.svelte': '<p>quiz-marker</p>',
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
    expect(output).toContain('quiz-marker');
    expect(output).toContain('runtime-marker');
    expect(output).toContain('style-marker');
  });

  it('serves its entry script, overrides and stylesheet in dev', async () => {
    const server = await createServer({
      ...buildInlineConfig(courseRoot, workspace),
      logLevel: 'silent',
      server: { middlewareMode: true, ws: false },
    });
    try {
      const { client } = server.environments;
      const load = async (url: string) =>
        (await client.transformRequest(url))?.code;

      expect(await load('virtual:tessera-main')).toContain("it's.css");
      expect(await load("/styles/it's.css")).toContain('style-marker');
      expect(await load('virtual:tessera-layout')).toContain('layout.svelte');
      expect(await load('virtual:tessera-quiz')).toContain('quiz.svelte');
      expect(await load('virtual:tessera-course-runtime')).toContain(
        'course.runtime.js',
      );
    } finally {
      await server.close();
    }
  });
});
