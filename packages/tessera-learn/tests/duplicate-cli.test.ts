import {
  assert,
  describe,
  it,
  expect,
  beforeEach,
  onTestFinished,
  vi,
} from 'vitest';
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  readlinkSync,
  realpathSync,
  renameSync,
  statSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { runDuplicate } from '../src/plugin/duplicate-cli.js';
import { readCourseConfig } from '../src/plugin/manifest.js';
import { makeWorkspace, printed } from './helpers.js';

const itPosix = it.skipIf(process.platform === 'win32');
// Windows only allows folder symlinks with a privilege that CI has.
const itDirSymlink = it.skipIf(process.platform === 'win32' && !process.env.CI);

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

function copyPath(...parts: string[]): string {
  return join(ws, 'courses', 'copy', ...parts);
}

function readCopyConfig(): string {
  return readFileSync(copyPath('course.config.js'), 'utf-8');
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

    const dest = copyPath();
    expect(existsSync(join(dest, 'course.config.js'))).toBe(true);
    expect(existsSync(join(dest, 'pages', 'index.svelte'))).toBe(true);
    expect(readCopyConfig()).toContain("title: 'Src'");

    expect(existsSync(join(dest, 'dist'))).toBe(false);
    expect(existsSync(join(dest, 'a11y-report.json'))).toBe(false);
    expect(existsSync(join(dest, 'node_modules'))).toBe(false);

    // Source untouched.
    expect(existsSync(join(src, 'dist', 'index.html'))).toBe(true);
    expect(existsSync(join(src, 'a11y-report.json'))).toBe(true);
  });

  it("copies the author's own zips and nested files that share a name with build output", () => {
    const src = seedCourse('src');
    const nested = [
      ['assets', 'widget', 'dist', 'index.js'],
      ['assets', 'widget', '.vite', 'manifest.json'],
      ['assets', 'widget', 'a11y-report.json'],
      ['assets', 'widget', '.tessera-notes'],
      ['assets', 'widget', 'exports', 'index.js'],
      ['source-files.zip'],
    ];
    const pruned = [
      ['.tessera-cache', 'x.txt'],
      ['.vite', 'x.txt'],
      ['exports', 'src-1.0.0.zip'],
      ['assets', 'widget', 'node_modules', 'dep', 'index.js'],
    ];
    for (const file of [...nested, ...pruned]) {
      mkdirSync(join(src, ...file.slice(0, -1)), { recursive: true });
      writeFileSync(join(src, ...file), 'x');
    }

    expect(runDuplicate('src', 'copy', ws)).toBe(0);

    const dest = copyPath();
    for (const file of nested) {
      expect(existsSync(join(dest, ...file)), file.join('/')).toBe(true);
    }
    for (const file of pruned) {
      expect(existsSync(join(dest, ...file)), file.join('/')).toBe(false);
    }
  });

  it('skips Exports/ only where the disk treats it as exports/', () => {
    const src = seedCourse('src');
    mkdirSync(join(src, 'Exports'));
    writeFileSync(join(src, 'Exports', 'src.zip'), 'x');
    const sameFolder = existsSync(join(src, 'exports'));

    expect(runDuplicate('src', 'copy', ws)).toBe(0);
    expect(existsSync(copyPath('Exports'))).toBe(!sameFolder);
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
      'a single-quoted key',
      "export default {\n  title: 'X',\n  'id': 'urn:uuid:original',\n};",
    ],
    [
      'an id: in a comment above the real one',
      "export default {\n  // set the id: below\n  title: 'X',\n  id: 'urn:uuid:original',\n};",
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
    const src = seedCourse('src', config);

    expect(runDuplicate('src', 'copy', ws)).toBe(0);

    expect(readFileSync(join(src, 'course.config.js'), 'utf-8')).toBe(config);
    const source = readCourseConfig(src);
    const copy = readCourseConfig(copyPath());
    assert(source.ok && copy.ok);
    expect(copy.config).toEqual({
      ...source.config,
      id: expect.stringMatching(/^urn:uuid:[0-9a-f-]{36}$/),
    });
    expect(readCopyConfig()).not.toContain('urn:uuid:original');
    const comments = config.match(/\/\/.*|\/\*[^]*?\*\//g) ?? [];
    for (const comment of comments) expect(readCopyConfig()).toContain(comment);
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

  itPosix.each([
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

      const copy = copyPath('course.config.js');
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

    const dest = copyPath();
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

  itPosix(
    'gives the copy its own id when the course folder is read-only',
    () => {
      const src = seedCourse(
        'src',
        "export default { id: 'urn:uuid:original' };",
      );
      chmodSync(src, 0o555);
      onTestFinished(() => {
        chmodSync(src, 0o755);
        chmodSync(copyPath(), 0o755);
      });

      expect(runDuplicate('src', 'copy', ws)).toBe(0);
      expect(readCopyConfig()).not.toContain('urn:uuid:original');
    },
  );

  itDirSymlink.each([
    ['a shared folder', '../../../shared/lib', 'shared/lib'],
    ['a folder in the course', '../lib', 'courses/copy/lib'],
    ['a parent folder', '..', 'courses/copy'],
  ])('keeps a relative symlink to %s', (_, text, expected) => {
    const src = seedCourse('src');
    mkdirSync(join(src, 'lib'));
    mkdirSync(join(ws, 'shared', 'lib'), { recursive: true });
    symlinkSync(text, join(src, 'pages', 'link'), 'dir');

    expect(runDuplicate('src', 'copy', ws)).toBe(0);
    expect(realpathSync.native(copyPath('pages', 'link'))).toBe(
      realpathSync.native(join(ws, expected)),
    );
  });

  it('keeps an absolute link to a shared folder', () => {
    const src = seedCourse('src');
    const shared = join(ws, 'shared');
    mkdirSync(shared);
    symlinkSync(shared, join(src, 'pages', 'link'), 'junction');

    expect(runDuplicate('src', 'copy', ws)).toBe(0);
    expect(realpathSync.native(copyPath('pages', 'link'))).toBe(
      realpathSync.native(shared),
    );
  });

  function expectLinkRefused(src: string) {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(runDuplicate('src', 'copy', ws)).toBe(1);
    expect(printed(err)).toContain(
      join(realpathSync.native(src), 'pages', 'link'),
    );
    expect(existsSync(copyPath())).toBe(false);
    expect(existsSync(join(src, 'pages', 'index.svelte'))).toBe(true);
  }

  it('refuses an absolute link into the source course', () => {
    const src = seedCourse('src');
    symlinkSync(join(src, 'pages'), join(src, 'pages', 'link'), 'junction');
    expectLinkRefused(src);
  });

  it('refuses a link that reaches a shared folder through the source course', () => {
    const src = seedCourse('src');
    mkdirSync(join(ws, 'shared'));
    symlinkSync(join(ws, 'shared'), join(src, 'lib'), 'junction');
    symlinkSync(join(src, 'lib'), join(src, 'pages', 'link'), 'junction');
    expectLinkRefused(src);
  });

  it('refuses a link that reaches a shared folder through a link to the source course', () => {
    const src = seedCourse('src');
    mkdirSync(join(ws, 'shared', 'lib'), { recursive: true });
    symlinkSync(join(ws, 'shared'), join(src, 'ext'), 'junction');
    symlinkSync(src, join(ws, 'alias'), 'junction');
    symlinkSync(
      join(ws, 'alias', 'ext', 'lib'),
      join(src, 'pages', 'link'),
      'junction',
    );
    expectLinkRefused(src);
  });

  itDirSymlink(
    'keeps a relative link through another link in the course',
    () => {
      const src = seedCourse('src');
      mkdirSync(join(ws, 'shared', 'sub'), { recursive: true });
      symlinkSync('../../shared', join(src, 'lib'), 'dir');
      symlinkSync('../lib/sub', join(src, 'pages', 'link'), 'dir');

      expect(runDuplicate('src', 'copy', ws)).toBe(0);
      expect(readlinkSync(copyPath('pages', 'link'))).toBe(
        readlinkSync(join(src, 'pages', 'link')),
      );
    },
  );

  itDirSymlink('refuses a relative link that names the source course', () => {
    const src = seedCourse('src');
    symlinkSync('../../src/pages', join(src, 'pages', 'link'), 'dir');
    expectLinkRefused(src);
  });

  itPosix.each([
    ['an absolute', () => `${ws}/courses/src/../../shared`],
    ['a relative', () => '../../src/../../shared'],
  ])(
    'refuses %s link that goes in and out of the source course',
    (_, target) => {
      const src = seedCourse('src');
      mkdirSync(join(ws, 'shared'));
      symlinkSync(target(), join(src, 'pages', 'link'));
      expectLinkRefused(src);
    },
  );

  itDirSymlink.each([
    ['build output', 'dist'],
    ['a folder in node_modules', 'node_modules/dep'],
  ])('refuses a relative link to %s, which is not copied', (_, target) => {
    const src = seedCourse('src');
    mkdirSync(join(src, target), { recursive: true });
    symlinkSync(`../${target}`, join(src, 'pages', 'link'), 'dir');
    expectLinkRefused(src);
  });

  itDirSymlink.each([
    ['nothing', false],
    ['another folder', true],
  ])(
    'refuses a link out of a symlinked course that would reach %s',
    (_, decoy) => {
      const real = join(ws, 'ext', 'real');
      mkdirSync(join(ws, 'ext', 'shared'), { recursive: true });
      const src = seedCourse('src');
      renameSync(src, real);
      symlinkSync(real, src, 'junction');
      symlinkSync('../../shared', join(real, 'pages', 'link'), 'dir');
      if (decoy) mkdirSync(join(ws, 'courses', 'shared'));
      expectLinkRefused(src);
    },
  );

  itDirSymlink('refuses a broken link that would work in the copy', () => {
    const real = join(ws, 'ext', 'real');
    mkdirSync(join(ws, 'ext'));
    const src = seedCourse('src');
    renameSync(src, real);
    symlinkSync(real, src, 'junction');
    // To a file: on Windows a broken link is copied as a file link, which can't
    // reach a folder.
    symlinkSync('../../shared.js', join(real, 'pages', 'link'), 'file');
    writeFileSync(join(ws, 'courses', 'shared.js'), '');
    expectLinkRefused(src);
  });

  itDirSymlink('keeps a link to a folder that is copied after it', () => {
    const src = seedCourse('src');
    mkdirSync(join(src, 'assets'));
    symlinkSync('../pages', join(src, 'assets', 'link'), 'dir');

    expect(runDuplicate('src', 'copy', ws)).toBe(0);
    expect(readdirSync(copyPath('assets', 'link'))).toEqual(['index.svelte']);
  });

  itPosix('keeps a link to the config', () => {
    const src = seedCourse('src');
    symlinkSync('../course.config.js', join(src, 'pages', 'config.js'));

    expect(runDuplicate('src', 'copy', ws)).toBe(0);
    expect(readFileSync(copyPath('pages', 'config.js'), 'utf-8')).toBe(
      readCopyConfig(),
    );
  });

  itPosix('keeps a link to a config that is itself a link', () => {
    const src = seedCourse('src');
    renameSync(join(src, 'course.config.js'), join(ws, 'shared.config.js'));
    symlinkSync('../../shared.config.js', join(src, 'course.config.js'));
    symlinkSync('../course.config.js', join(src, 'pages', 'config.js'));

    expect(runDuplicate('src', 'copy', ws)).toBe(0);
    expect(realpathSync.native(copyPath('pages', 'config.js'))).toBe(
      realpathSync.native(copyPath('course.config.js')),
    );
  });

  itPosix('copies a broken symlink as it is', () => {
    const src = seedCourse('src');
    symlinkSync('me@host.1:2', join(src, 'pages', '.#index.svelte'));

    expect(runDuplicate('src', 'copy', ws)).toBe(0);
    expect(readlinkSync(copyPath('pages', '.#index.svelte'))).toBe(
      'me@host.1:2',
    );
  });

  itPosix.each([
    [0o600, 0o600],
    [0o664, 0o664],
    [0o444, 0o644],
  ])('copies a config with mode %o as %o', (mode, expected) => {
    const src = seedCourse('src');
    chmodSync(join(src, 'course.config.js'), mode);

    expect(runDuplicate('src', 'copy', ws)).toBe(0);
    const copy = copyPath('course.config.js');
    expect(statSync(copy).mode & 0o777).toBe(expected);
  });

  it('removes the new folder when it fails after copying', () => {
    const src = join(ws, 'courses', 'src');
    // A folder in place of the config copies, then can't be read.
    mkdirSync(join(src, 'course.config.js'), { recursive: true });
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});

    expect(runDuplicate('src', 'copy', ws)).toBe(1);
    expect(printed(err)).toContain('[tessera duplicate] ');
    expect(existsSync(copyPath())).toBe(false);
    expect(existsSync(src)).toBe(true);
  });

  itPosix('removes read-only folders when it fails after copying', () => {
    const src = seedCourse('src');
    const locked = join(src, 'assets', 'locked');
    mkdirSync(locked, { recursive: true });
    writeFileSync(join(locked, 'a.txt'), 'a');
    chmodSync(locked, 0o555);
    chmodSync(join(src, 'assets'), 0o555);
    onTestFinished(() => {
      for (const dir of [join(src, 'assets'), copyPath('assets')]) {
        if (!existsSync(dir)) continue;
        chmodSync(dir, 0o755);
        chmodSync(join(dir, 'locked'), 0o755);
      }
    });
    const link = join(src, 'pages', 'link');
    symlinkSync(join(src, 'pages'), link);
    expectLinkRefused(src);
    expect(statSync(locked).mode & 0o777).toBe(0o555);

    unlinkSync(link);
    expect(runDuplicate('src', 'copy', ws)).toBe(0);
  });

  itPosix('keeps a private course folder private', () => {
    chmodSync(seedCourse('src'), 0o700);
    expect(runDuplicate('src', 'copy', ws)).toBe(0);
    expect(statSync(copyPath()).mode & 0o777).toBe(0o700);
  });

  it('keeps Windows line endings when it adds an id', () => {
    seedCourse('src', "export default {\r\n  title: 'X',\r\n};\r\n");

    expect(runDuplicate('src', 'copy', ws)).toBe(0);
    expect(readCopyConfig()).toMatch(/id: 'urn:uuid/);
    expect(readCopyConfig()).not.toMatch(/(?<!\r)\n/);
  });

  it('reminds the author to update the title and any xapi activityId', () => {
    seedCourse('src');
    expect(runDuplicate('src', 'copy', ws)).toBe(0);
    expect(printed(vi.mocked(console.log))).toContain(
      'update the title and any xapi activityId in courses/copy/course.config.js',
    );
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
    expect(existsSync(copyPath())).toBe(false);
  });

  it('errors when run outside a workspace', () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const code = runDuplicate('src', 'copy', tmpdir());
    expect(code).toBe(1);
    expect(printed(err).toLowerCase()).toContain('workspace');
  });

  it('refuses when <new> already exists and leaves it untouched', () => {
    seedCourse('src');
    const dest = copyPath();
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

    const dest = copyPath();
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
