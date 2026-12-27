import { describe, it, expect, vi } from 'vitest';
import { mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  BuildContext,
  isInside,
  projectFileRel,
} from '../src/plugin/build-context.js';
import { resolvedConfig } from './helpers/plugin.js';
import { tempDir } from './helpers.js';

const root = resolve('/project');

function configureWith(outDir: string, command: 'build' | 'serve' = 'build') {
  new BuildContext().configure(resolvedConfig(root, command, outDir));
}

describe('BuildContext.configure', () => {
  it.each(['.', '..'])('rejects a build outDir of "%s"', (outDir) => {
    expect(() => configureWith(outDir)).toThrow(
      /must not be or contain the project root/,
    );
  });

  it.each(['exports', 'Exports'])(
    'rejects a build outDir of "%s", the exports folder',
    (outDir) => {
      expect(() => configureWith(outDir)).toThrow(
        /must not be or contain the course's exports folder/,
      );
    },
  );

  it.each([
    ['outDir links to exports/', 'exports', 'build'],
    ['exports/ links to outDir', 'build', 'exports'],
  ])('rejects a build when %s', (_, target, link) => {
    const course = tempDir();
    mkdirSync(join(course, target));
    symlinkSync(join(course, target), join(course, link), 'junction');
    expect(() =>
      new BuildContext().configure(resolvedConfig(course, 'build', 'build')),
    ).toThrow(/must not be or contain the course's exports folder/);
  });

  it.each([
    ['a folder in outDir', 'build/packages', true],
    ['a folder in an outDir that does not exist yet', 'build/packages', false],
    ['an outDir that does not exist yet', 'build', false],
  ])('rejects a build when exports/ links to %s', (_, target, exists) => {
    const course = tempDir();
    if (exists) mkdirSync(join(course, target), { recursive: true });
    symlinkSync(join(course, target), join(course, 'exports'), 'junction');
    expect(() =>
      new BuildContext().configure(resolvedConfig(course, 'build', 'build')),
    ).toThrow(/must not be or contain the course's exports folder/);
  });

  it('accepts an exports/ that links outside outDir', () => {
    const course = tempDir();
    symlinkSync(tempDir(), join(course, 'exports'), 'junction');
    expect(() =>
      new BuildContext().configure(resolvedConfig(course, 'build', 'build')),
    ).not.toThrow();
  });

  it('accepts an outDir inside or beside the project', () => {
    expect(() => configureWith('build')).not.toThrow();
    expect(() => configureWith('../out')).not.toThrow();
  });

  it('ignores outDir outside a build', () => {
    expect(() => configureWith('.', 'serve')).not.toThrow();
  });
});

describe('isInside', () => {
  it('treats a ..-prefixed directory name as inside', () => {
    expect(isInside(root, resolve(root, '..foo', 'page.svelte'))).toBe(true);
    expect(isInside(root, resolve(root, '..', 'page.svelte'))).toBe(false);
  });
});

describe('projectFileRel', () => {
  const page = 'pages/welcome.svelte';

  it('returns the project-relative path for an author file', () => {
    expect(projectFileRel(resolve(root, page), root)).toBe(page);
    expect(projectFileRel(resolve(root, '..foo', 'x.svelte'), root)).toBe(
      '..foo/x.svelte',
    );
  });

  it('resolves a relative filename against the cwd, as Svelte reports it', () => {
    const ws = tempDir();
    vi.spyOn(process, 'cwd').mockReturnValue(ws);
    const course = join('courses', 'intro');
    const courseRoot = resolve(ws, course);

    expect(projectFileRel(join(course, page), courseRoot)).toBe(page);
    expect(projectFileRel(join('shared', 'Button.svelte'), courseRoot)).toBe(
      null,
    );
  });

  it.each([
    ['a missing filename', undefined],
    ['a \\0 virtual id', '\0virtual:tessera-pages'],
    ['a bare virtual id', 'virtual:tessera-main'],
    ['a file outside the project', resolve(root, '..', 'other', 'x.svelte')],
    ['a dependency', resolve(root, 'node_modules', 'lib', 'x.svelte')],
  ])('skips %s', (_label, filename) => {
    vi.spyOn(process, 'cwd').mockReturnValue(root);
    expect(projectFileRel(filename, root)).toBeNull();
  });

  it.each([
    ['whose name contains node_modules', 'node_modules-demo'],
    ['named node_modules', 'node_modules'],
    ['whose name contains virtual:', 'virtual:labs'],
  ])('checks a project under a folder %s', (_label, folder) => {
    const nested = resolve('/work', folder, 'course');
    expect(projectFileRel(resolve(nested, page), nested)).toBe(page);
  });

  // Windows does not allow `:` in a folder name.
  it.skipIf(process.platform === 'win32')(
    'checks a file under a virtual:-named folder reported relative to the cwd',
    () => {
      const ws = tempDir();
      vi.spyOn(process, 'cwd').mockReturnValue(ws);
      const course = join('virtual:labs', 'course');
      const courseRoot = resolve(ws, course);
      mkdirSync(resolve(courseRoot, 'pages'), { recursive: true });
      writeFileSync(resolve(courseRoot, page), '');

      expect(projectFileRel(join(course, page), courseRoot)).toBe(page);
    },
  );
});
