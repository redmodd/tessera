import { describe, it, expect, beforeEach } from 'vitest';
import {
  existsSync,
  readFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  cpSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { execSync, spawnSync } from 'node:child_process';

let testDir: string;

const PKG_ROOT = resolve(import.meta.dirname, '..');
const CLI_PATH = resolve(PKG_ROOT, 'dist', 'index.js');

function readJson(...path: string[]) {
  return JSON.parse(readFileSync(resolve(...path), 'utf-8'));
}

function runCLI(args: string[], cli = CLI_PATH) {
  const { stdout, stderr, status } = spawnSync(
    process.execPath,
    [cli, ...args],
    { cwd: testDir, encoding: 'utf-8', timeout: 30000 },
  );
  return { stdout, stderr, output: stdout + stderr, exitCode: status };
}

beforeEach(() => {
  testDir = mkdtempSync(join(tmpdir(), 'tessera-scaffold-test-'));
  return () => rmSync(testDir, { recursive: true, force: true });
});

// Build CLI (and copy the course template) before tests run.
execSync('pnpm build', {
  cwd: PKG_ROOT,
  stdio: 'ignore',
});

const SEED = 'courses/starter-course';

describe('create-tessera workspace scaffold', () => {
  it('prints usage when no arguments provided', () => {
    const { output, exitCode } = runCLI([]);
    expect(exitCode).toBe(1);
    expect(output).toContain('Usage:');
  });

  it('prints usage with --help', () => {
    const { stdout, exitCode } = runCLI(['--help']);
    expect(exitCode).toBe(0);
    expect(stdout).toContain('Usage:');
  });

  it('errors when directory already exists', () => {
    mkdirSync(resolve(testDir, 'existing-dir'));
    const { stderr, exitCode } = runCLI(['existing-dir']);
    expect(exitCode).toBe(1);
    expect(stderr).toContain('already exists');
  });

  it('errors on unknown flags', () => {
    const { stderr, exitCode } = runCLI(['--version']);
    expect(exitCode).toBe(1);
    expect(stderr).toContain('Unknown option');
  });

  it('emits the workspace shell at the root', () => {
    runCLI(['my-courses']);
    const ws = resolve(testDir, 'my-courses');
    expect(existsSync(resolve(ws, 'package.json'))).toBe(true);
    expect(existsSync(resolve(ws, '.gitignore'))).toBe(true);
    expect(existsSync(resolve(ws, '_gitignore'))).toBe(false);
    expect(existsSync(resolve(ws, 'AGENTS.md'))).toBe(true);
    expect(existsSync(resolve(ws, 'CLAUDE.md'))).toBe(false);
    expect(existsSync(resolve(ws, 'README.md'))).toBe(true);
    expect(existsSync(resolve(ws, 'shared/Button.svelte'))).toBe(true);
    expect(existsSync(resolve(ws, 'shared/tokens.css'))).toBe(true);
    // No course content at the workspace root — courses live under courses/.
    expect(existsSync(resolve(ws, 'course.config.js'))).toBe(false);
    expect(existsSync(resolve(ws, 'pages'))).toBe(false);
  });

  it('ignores build output without hiding course files', () => {
    runCLI(['my-courses']);
    const ws = resolve(testDir, 'my-courses');
    const git = (args: string[], input?: string) =>
      spawnSync('git', args, { cwd: ws, encoding: 'utf-8', input });
    expect(git(['init', '-q']).status).toBe(0);

    const ignored = [
      `${SEED}/dist/index.html`,
      `${SEED}/a11y-report.json`,
      // Git sees a linked exports folder as a file.
      `${SEED}/exports`,
      `${SEED}/exports/starter-course-1.0.0.zip`,
      'node_modules/vite/package.json',
      '.env',
    ];
    const kept = [
      `${SEED}/course.config.js`,
      `${SEED}/source-files.zip`,
      `${SEED}/assets/handout.zip`,
      `${SEED}/assets/dist/diagram.png`,
      'shared/files/template.zip',
    ];
    const { stdout } = git(
      ['check-ignore', '--no-index', '--stdin'],
      [...ignored, ...kept].join('\n'),
    );
    expect(stdout.trim().split(/\r?\n/)).toEqual(ignored);
  });

  it('lands the first course under courses/starter-course', () => {
    runCLI(['my-courses']);
    const ws = resolve(testDir, 'my-courses');
    expect(existsSync(resolve(ws, SEED, 'course.config.js'))).toBe(true);
    expect(existsSync(resolve(ws, SEED, 'layout.svelte'))).toBe(true);
    expect(
      existsSync(resolve(ws, SEED, 'pages/01-getting-started/_meta.js')),
    ).toBe(true);
    expect(existsSync(resolve(ws, SEED, 'styles/custom.css'))).toBe(true);
  });

  it('uses pass-through root scripts so an explicit course is forwarded', () => {
    runCLI(['my-courses']);
    const pkg = readJson(testDir, 'my-courses', 'package.json');
    expect(pkg.name).toBe('my-courses');
    expect(pkg.private).toBe(true);
    expect(pkg.scripts.dev).toBe('tessera dev');
    expect(pkg.scripts.export).toBe('tessera export');
    expect(pkg.scripts.validate).toBe('tessera validate');
    expect(pkg.scripts.a11y).toBe('tessera a11y');
    expect(pkg.scripts.check).toBe('tessera check');
    expect(pkg.scripts.new).toBe('tessera new');
    expect(pkg.devDependencies['@axe-core/playwright']).toBeDefined();
    expect(pkg.devDependencies.playwright).toBeDefined();
    expect(pkg.devDependencies.vite).toBeUndefined();
  });

  it('pins the tessera-learn, svelte and pnpm versions this repo uses', () => {
    runCLI(['my-courses']);
    const pkg = readJson(testDir, 'my-courses', 'package.json');
    const own = readJson(PKG_ROOT, 'package.json');
    const framework = readJson(PKG_ROOT, '..', 'tessera-learn', 'package.json');
    const root = readJson(PKG_ROOT, '..', '..', 'package.json');
    expect(pkg.dependencies['tessera-learn']).toBe(own.version);
    expect(pkg.devDependencies.svelte).toBe(framework.peerDependencies.svelte);
    expect(pkg.packageManager).toBe(root.packageManager);
  });

  it('scaffolds standalone when tessera-learn is not resolvable (published install)', () => {
    const cli = join(testDir, 'cli');
    for (const path of ['dist', 'templates', 'package.json']) {
      cpSync(join(PKG_ROOT, path), join(cli, path), { recursive: true });
    }

    const { output, exitCode } = runCLI(['ws'], join(cli, 'dist', 'index.js'));
    expect(exitCode, output).toBe(0);
  });

  it('prints a short error and removes the workspace when it fails part way', () => {
    const cli = join(testDir, 'cli');
    for (const path of ['dist/index.js', 'templates', 'package.json']) {
      cpSync(join(PKG_ROOT, path), join(cli, path), { recursive: true });
    }

    const { stderr, exitCode } = runCLI(['ws'], join(cli, 'dist', 'index.js'));
    expect(exitCode).toBe(1);
    expect(stderr).toMatch(/^Error: ENOENT.*\n$/);
    expect(existsSync(join(testDir, 'ws'))).toBe(false);
  });

  it('scaffolds AGENTS.md as a root pointer, not a copy of the guide', () => {
    runCLI(['my-courses']);
    const ws = resolve(testDir, 'my-courses');
    const agents = readFileSync(resolve(ws, 'AGENTS.md'), 'utf-8');
    expect(agents).toContain('@./node_modules/tessera-learn/AGENTS.md');
    expect(agents).toContain('## Project notes');
    expect(agents.length).toBeLessThan(2000);
    // Pointers live only at the root — never stamped per course.
    expect(existsSync(resolve(ws, SEED, 'AGENTS.md'))).toBe(false);
  });

  it('scaffolds a human-facing README headed by the workspace name, not the guide', () => {
    runCLI(['my-courses']);
    const readme = readFileSync(
      resolve(testDir, 'my-courses', 'README.md'),
      'utf-8',
    );
    expect(readme).toContain('# my-courses');
    expect(readme).toContain('pnpm install');
    expect(readme).toContain('pnpm dev starter-course');
    expect(readme).toContain('AGENTS.md');
    expect(readme).not.toContain('@./node_modules/tessera-learn/AGENTS.md');
  });

  it('derives the seed course title from the course name', () => {
    runCLI(['my-courses']);
    const config = readFileSync(
      resolve(testDir, 'my-courses', SEED, 'course.config.js'),
      'utf-8',
    );
    expect(config).toContain("title: 'Starter Course'");
  });

  it('mints a unique urn:uuid id for the seed course', () => {
    runCLI(['my-courses']);
    const config = readFileSync(
      resolve(testDir, 'my-courses', SEED, 'course.config.js'),
      'utf-8',
    );
    expect(config).toMatch(/id: 'urn:uuid:[0-9a-f-]{36}'/);
    expect(config).not.toContain('__COURSE_ID__');
  });

  it('leads the "Next steps" hint with pnpm and shows how to add courses', () => {
    const { stdout } = runCLI(['pnpm-courses']);
    expect(stdout).toContain('pnpm install');
    expect(stdout).toContain('pnpm dev starter-course');
    expect(stdout).toContain('tessera new');
    expect(stdout).not.toContain('npm run dev');
  });
});
