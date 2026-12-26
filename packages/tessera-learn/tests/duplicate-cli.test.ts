import { assert, describe, it, expect, beforeEach, vi } from 'vitest';
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  renameSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { runDuplicate } from '../src/plugin/duplicate-cli.js';
import { readCourseConfig } from '../src/plugin/manifest.js';
import { makeWorkspace, printed } from './helpers.js';

let ws: string;

function seedCourse(
  name: string,
  config = "export default { title: 'Src' };",
): string {
  const dir = join(ws, 'courses', name);
  mkdirSync(join(dir, 'pages'), { recursive: true });
  writeFileSync(join(dir, 'course.config.js'), config);
  writeFileSync(join(dir, 'pages', 'index.svelte'), '<h1>hi</h1>');
  return dir;
}

function readCopyConfig(): string {
  return readFileSync(join(ws, 'courses', 'copy', 'course.config.js'), 'utf-8');
}

beforeEach(() => {
  ws = makeWorkspace();
  vi.spyOn(console, 'log').mockImplementation(() => {});
});

describe('runDuplicate', () => {
  it('copies source files, skips build artifacts, leaves the source intact', () => {
    const src = seedCourse('src');
    // Artifacts that must not travel with the copy.
    mkdirSync(join(src, 'dist'), { recursive: true });
    writeFileSync(join(src, 'dist', 'index.html'), '<html></html>');
    writeFileSync(join(src, 'a11y-report.json'), '{}');
    mkdirSync(join(src, 'node_modules', '.tessera-a11y'), { recursive: true });
    writeFileSync(join(src, 'node_modules', '.tessera-a11y', 'index.html'), '');

    const code = runDuplicate('src', 'copy', ws);
    expect(code).toBe(0);

    const dest = join(ws, 'courses', 'copy');
    expect(existsSync(join(dest, 'course.config.js'))).toBe(true);
    expect(existsSync(join(dest, 'pages', 'index.svelte'))).toBe(true);
    expect(readFileSync(join(dest, 'course.config.js'), 'utf-8')).toContain(
      "title: 'Src'",
    );

    expect(existsSync(join(dest, 'dist'))).toBe(false);
    expect(existsSync(join(dest, 'a11y-report.json'))).toBe(false);
    expect(existsSync(join(dest, 'node_modules'))).toBe(false);

    // Source untouched.
    expect(existsSync(join(src, 'dist', 'index.html'))).toBe(true);
    expect(existsSync(join(src, 'a11y-report.json'))).toBe(true);
  });

  it('copies nested files that share a name with build output', () => {
    const src = seedCourse('src');
    const nested = [
      ['assets', 'widget', 'dist', 'index.js'],
      ['assets', 'widget', '.vite', 'manifest.json'],
      ['assets', 'widget', 'a11y-report.json'],
      ['assets', 'widget', '.tessera-notes'],
    ];
    const pruned = [
      ['.tessera-cache', 'x.txt'],
      ['.vite', 'x.txt'],
      ['assets', 'widget', 'node_modules', 'dep', 'index.js'],
    ];
    for (const file of [...nested, ...pruned]) {
      mkdirSync(join(src, ...file.slice(0, -1)), { recursive: true });
      writeFileSync(join(src, ...file), 'x');
    }

    expect(runDuplicate('src', 'copy', ws)).toBe(0);

    const dest = join(ws, 'courses', 'copy');
    for (const file of nested) {
      expect(existsSync(join(dest, ...file)), file.join('/')).toBe(true);
    }
    for (const file of pruned) {
      expect(existsSync(join(dest, ...file)), file.join('/')).toBe(false);
    }
  });

  it('regenerates the course id so the copy is a distinct course', () => {
    const src = seedCourse(
      'src',
      "export default {\n  title: 'Src',\n  id: 'urn:uuid:original',\n};",
    );

    expect(runDuplicate('src', 'copy', ws)).toBe(0);

    const copy = readCopyConfig();
    expect(copy).not.toContain('urn:uuid:original');
    expect(copy).toMatch(/id: 'urn:uuid:[0-9a-f-]{36}'/);
    // Source id is untouched.
    expect(readFileSync(join(src, 'course.config.js'), 'utf-8')).toContain(
      'urn:uuid:original',
    );
  });

  it('regenerates a backtick-quoted id', () => {
    seedCourse(
      'src',
      'export default {\n  title: "Src",\n  id: `urn:uuid:original`,\n};',
    );

    expect(runDuplicate('src', 'copy', ws)).toBe(0);

    const copy = readCopyConfig();
    expect(copy).not.toContain('urn:uuid:original');
    expect(copy).toMatch(/id: 'urn:uuid:[0-9a-f-]{36}'/);
  });

  it('rewrites a quoted top-level id key in place', () => {
    seedCourse(
      'src',
      "export default {\n  title: 'Src',\n  'id': 'urn:uuid:original',\n};",
    );

    expect(runDuplicate('src', 'copy', ws)).toBe(0);

    const copy = readCopyConfig();
    expect(copy).not.toContain('urn:uuid:original');
    expect(copy.match(/\bid'?\s*:/g)).toHaveLength(1);
    expect(copy).toMatch(/id': 'urn:uuid:[0-9a-f-]{36}'/);
  });

  it('rewrites the real id and leaves an id: mentioned in a comment alone', () => {
    seedCourse(
      'src',
      "export default {\n  // remember to set the id: properly\n  title: 'X',\n  id: 'urn:uuid:original',\n};",
    );

    expect(runDuplicate('src', 'copy', ws)).toBe(0);

    const copy = readCopyConfig();
    expect(copy).not.toContain('urn:uuid:original');
    expect(copy).toContain('// remember to set the id: properly');
    expect(copy.match(/^\s*id\s*:/gm)).toHaveLength(1);
  });

  it.each([
    [
      'a one-line config',
      "export default { id: 'urn:uuid:original', title: 'X' };",
    ],
    [
      'a one-line config with id last',
      "export default { title: 'X', id: 'urn:uuid:original' };",
    ],
    [
      'a double-quoted key',
      'export default {\n  "title": "X",\n  "id": "urn:uuid:original"\n};',
    ],
    [
      'a value on the line after the key',
      "export default {\n  title: 'X',\n  id:\n    'urn:uuid:original',\n};",
    ],
    [
      'a repeated key',
      "export default {\n  id: 'first',\n  title: 'X',\n  id: 'urn:uuid:original',\n};",
    ],
    [
      'an id: line in a block comment',
      "/*\nid: 'example'\n*/\nexport default {\n  title: 'X',\n  id: 'urn:uuid:original',\n};",
    ],
    [
      'a nested id',
      "export default {\n  branding: {\n    id: 'nested',\n  },\n  title: 'X',\n  id: 'urn:uuid:original',\n};",
    ],
    ['a non-string id', "export default {\n  title: 'X',\n  id: 123,\n};"],
    ['no id', "export default { title: 'X' };"],
    ['no id, and one in a string', "export default { title: 'X, id: 1' };"],
    [
      'no id, and one in a comment',
      "// set the id: below\nexport default {\n  title: 'X',\n};",
    ],
  ])('gives the copy its own id with %s', (_, config) => {
    seedCourse('src', config);

    expect(runDuplicate('src', 'copy', ws)).toBe(0);

    const source = readCourseConfig(join(ws, 'courses', 'src'));
    const copy = readCourseConfig(join(ws, 'courses', 'copy'));
    assert(source.ok && copy.ok);
    expect(copy.config).toEqual({
      ...source.config,
      id: expect.stringMatching(/^urn:uuid:[0-9a-f-]{36}$/),
    });
    expect(readCopyConfig()).not.toContain('urn:uuid:original');
  });

  it.each([
    ['a call', "export default makeConfig('src');"],
    [
      'a variable',
      "const config = {\n  id: 'urn:uuid:original',\n};\nexport default config;",
    ],
    [
      'a spread that may set the id',
      "export default { id: 'urn:uuid:original', ...base };",
    ],
    ['a syntax error', "export default { id: 'urn:uuid:original', title: };"],
  ])('warns and leaves the config alone when it exports %s', (_, config) => {
    seedCourse('src', config);

    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(runDuplicate('src', 'copy', ws)).toBe(0);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('Could not set a unique id'),
    );
    expect(readCopyConfig()).toBe(config);
  });

  it.skipIf(process.platform === 'win32').each([
    ['an id', "export default { id: 'urn:uuid:original' };"],
    ['an id it cannot set', 'export default makeConfig();'],
  ])(
    'gives the copy its own file for a symlinked config with %s',
    (_, text) => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      const src = seedCourse('src', text);
      const shared = join(ws, 'shared.config.js');
      renameSync(join(src, 'course.config.js'), shared);
      symlinkSync(shared, join(src, 'course.config.js'));

      expect(runDuplicate('src', 'copy', ws)).toBe(0);

      const copy = join(ws, 'courses', 'copy', 'course.config.js');
      expect(lstatSync(copy).isSymbolicLink()).toBe(false);
      expect(readFileSync(shared, 'utf-8')).toBe(text);
      expect(readCopyConfig()).not.toContain('urn:uuid:original');
    },
  );

  it('copies the contents of a symlinked course folder', () => {
    const config = "export default { id: 'urn:uuid:original' };";
    const real = seedCourse('real', config);
    mkdirSync(join(real, 'dist'));
    symlinkSync(real, join(ws, 'courses', 'src'), 'junction');

    expect(runDuplicate('src', 'copy', ws)).toBe(0);

    const dest = join(ws, 'courses', 'copy');
    expect(lstatSync(dest).isSymbolicLink()).toBe(false);
    expect(existsSync(join(dest, 'pages', 'index.svelte'))).toBe(true);
    expect(existsSync(join(dest, 'dist'))).toBe(false);
    expect(readFileSync(join(real, 'course.config.js'), 'utf-8')).toBe(config);
    expect(readCopyConfig()).not.toContain('urn:uuid:original');
  });

  it('gives the copy its own id when the config is read-only', () => {
    const src = seedCourse(
      'src',
      "export default { id: 'urn:uuid:original' };",
    );
    chmodSync(join(src, 'course.config.js'), 0o444);

    expect(runDuplicate('src', 'copy', ws)).toBe(0);
    expect(readCopyConfig()).not.toContain('urn:uuid:original');
  });

  it('removes the new folder when it fails after copying', () => {
    const src = join(ws, 'courses', 'src');
    // A folder in place of the config copies, then can't be read.
    mkdirSync(join(src, 'course.config.js'), { recursive: true });
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});

    expect(runDuplicate('src', 'copy', ws)).toBe(1);
    expect(printed(err)).toContain('[tessera duplicate] EISDIR');
    expect(existsSync(join(ws, 'courses', 'copy'))).toBe(false);
    expect(existsSync(src)).toBe(true);
  });

  it('keeps Windows line endings when it adds an id', () => {
    seedCourse('src', "export default {\r\n  title: 'X',\r\n};\r\n");

    expect(runDuplicate('src', 'copy', ws)).toBe(0);
    expect(readCopyConfig()).toMatch(/id: 'urn:uuid/);
    expect(readCopyConfig()).not.toMatch(/(?<!\r)\n/);
  });

  it.each([
    [
      'the xapi activityId when there is one',
      "export default { xapi: { activityId: 'https://example.com/a' } };",
      'update the title and the xapi activityId in',
    ],
    ['only the title otherwise', 'export default {};', 'update the title in'],
  ])('reminds the author to update %s', (_, config, reminder) => {
    seedCourse('src', config);
    expect(runDuplicate('src', 'copy', ws)).toBe(0);
    expect(printed(vi.mocked(console.log))).toContain(reminder);
  });

  it('rejects an invalid <new> name', () => {
    seedCourse('src');
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const code = runDuplicate('src', 'Bad Name', ws);
    expect(code).toBe(1);
    expect(printed(err).toLowerCase()).toContain('lowercase');
    expect(existsSync(join(ws, 'courses', 'Bad Name'))).toBe(false);
  });

  it('errors when <source> is not a course', () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const code = runDuplicate('missing', 'copy', ws);
    expect(code).toBe(1);
    expect(printed(err)).toContain('not found');
    expect(existsSync(join(ws, 'courses', 'copy'))).toBe(false);
  });

  it('errors when run outside a workspace', () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const code = runDuplicate('src', 'copy', tmpdir());
    expect(code).toBe(1);
    expect(printed(err).toLowerCase()).toContain('workspace');
  });

  it('refuses when <new> already exists and leaves it untouched', () => {
    seedCourse('src');
    const dest = join(ws, 'courses', 'copy');
    mkdirSync(dest, { recursive: true });
    writeFileSync(join(dest, 'marker.txt'), 'original');

    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const code = runDuplicate('src', 'copy', ws);
    expect(code).toBe(1);
    expect(printed(err)).toContain('already exists');
    // Pre-existing dir untouched, no partial overwrite.
    expect(readFileSync(join(dest, 'marker.txt'), 'utf-8')).toBe('original');
    expect(existsSync(join(dest, 'course.config.js'))).toBe(false);
  });

  it('copies a source course whose name collides with a skip entry', () => {
    seedCourse('dist');
    const code = runDuplicate('dist', 'copy', ws);
    expect(code).toBe(0);

    const dest = join(ws, 'courses', 'copy');
    expect(existsSync(join(dest, 'course.config.js'))).toBe(true);
    expect(existsSync(join(dest, 'pages', 'index.svelte'))).toBe(true);
  });

  it('names both course folders with / separators', () => {
    seedCourse('src');
    expect(runDuplicate('src', 'copy', ws)).toBe(0);
    expect(printed(vi.mocked(console.log))).toContain(
      'Created courses/copy (duplicated from courses/src).',
    );
  });
});
