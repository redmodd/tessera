import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const execFileAsync = promisify(execFile);

const REPO_ROOT = process.cwd();
const FIXTURES_ROOT = resolve(REPO_ROOT, 'tests/fixtures');
export const VARIANTS_ROOT = resolve(REPO_ROOT, 'tests/.e2e-variants');

export type Standard = 'web' | 'scorm12' | 'scorm2004' | 'cmi5' | 'xapi';
export type FixtureName =
  | 'free'
  | 'custom-quiz'
  | 'custom-layout'
  | 'broken-page'
  | 'quiz-timing'
  | 'standalone-weight'
  | 'page-weight'
  | 'completion-quiz';

interface FixtureSpec {
  source: string;
  standards: readonly Standard[];
  // Course-level settings for this variant. Keys are replaced whole, so
  // `completion` arrives without the fields of the mode it replaces.
  overrides?: Record<string, unknown>;
}

const FIXTURES: Record<FixtureName, FixtureSpec> = {
  free: {
    source: resolve(FIXTURES_ROOT, 'courses/free'),
    standards: ['web', 'scorm12', 'scorm2004', 'cmi5', 'xapi'],
  },
  'custom-quiz': {
    source: resolve(FIXTURES_ROOT, 'courses/custom-quiz'),
    standards: ['scorm12', 'scorm2004', 'cmi5', 'xapi'],
  },
  'custom-layout': {
    source: resolve(FIXTURES_ROOT, 'courses/custom-layout'),
    standards: ['web'],
  },
  'broken-page': {
    source: resolve(FIXTURES_ROOT, 'courses/broken-page'),
    standards: ['web'],
  },
  // Its own fixture, not extra pages in `free`: cmi.core.score.raw is the
  // course score, so adding graded quizzes to `free` would change what every
  // existing roundtrip assertion there sees.
  'completion-quiz': {
    source: resolve(FIXTURES_ROOT, 'courses/free'),
    standards: ['scorm2004'],
    overrides: { completion: { mode: 'quiz' } },
  },
  'quiz-timing': {
    source: resolve(FIXTURES_ROOT, 'courses/quiz-timing'),
    standards: ['scorm12', 'scorm2004', 'cmi5', 'xapi'],
  },
  'standalone-weight': {
    source: resolve(FIXTURES_ROOT, 'courses/standalone-weight'),
    standards: ['scorm12', 'scorm2004', 'cmi5'],
  },
  'page-weight': {
    source: resolve(FIXTURES_ROOT, 'courses/page-weight'),
    standards: ['scorm12'],
  },
};

export function variantDir(fixture: FixtureName, standard: Standard): string {
  return resolve(VARIANTS_ROOT, fixture, standard);
}

// pnpm doesn't hoist these to the repo root.
export const VITE_BIN = resolve(FIXTURES_ROOT, 'node_modules/.bin/vite');

// Run with `node` directly; pnpm skips the .bin/tessera shim when dist isn't built at install time (CI builds after).
export const TESSERA_CLI = resolve(
  FIXTURES_ROOT,
  'node_modules/tessera-learn/dist/plugin/cli.js',
);

export function fixtureSource(fixture: FixtureName): string {
  return FIXTURES[fixture].source;
}

/**
 * Run a command and surface stderr on failure. promisify(exec) attaches
 * stdout/stderr to the error object but the default error message is just
 * "Command failed: ..." — useless for debugging a parallel build that died.
 */
async function run(
  file: string,
  args: string[],
  opts: { cwd: string; timeout: number },
): Promise<void> {
  try {
    await execFileAsync(file, args, opts);
  } catch (err) {
    const e = err as { stdout?: string; stderr?: string; message: string };
    throw new Error(
      `${e.message}\n--- stdout ---\n${e.stdout ?? ''}\n--- stderr ---\n${e.stderr ?? ''}`,
    );
  }
}

// Paths JSON.stringify would drop or rewrite: functions, undefined, symbols,
// non-finite numbers, and anything that isn't a plain object or array.
function lossyPaths(value: unknown, path = ''): string[] {
  const type = typeof value;
  if (value === null || type === 'string' || type === 'boolean') return [];
  if (type === 'number')
    return Number.isFinite(value) ? [] : [path || '(root)'];
  if (Array.isArray(value))
    return value.flatMap((item, i) => lossyPaths(item, `${path}[${i}]`));
  if (type === 'object') {
    const proto = Object.getPrototypeOf(value);
    if (proto === Object.prototype || proto === null)
      return Object.entries(value as object).flatMap(([key, item]) =>
        lossyPaths(item, path ? `${path}.${key}` : key),
      );
  }
  return [path || '(root)'];
}

// Importing and re-serializing rather than patching the source text: a regex has
// to guess where a setting's braces end, and patches the wrong span once that
// setting gains a nested object.
async function applyOverrides(
  dir: string,
  overrides: Record<string, unknown>,
): Promise<void> {
  const configPath = resolve(dir, 'course.config.js');
  const base = (await import(pathToFileURL(configPath).href)).default;
  const merged = { ...base, ...overrides };
  const lossy = lossyPaths(merged);
  if (lossy.length > 0) {
    throw new Error(
      `${configPath} holds values JSON cannot carry (${lossy.join(', ')}); ` +
        `an overridden variant would silently ship something else.`,
    );
  }
  writeFileSync(
    configPath,
    `export default ${JSON.stringify(merged, null, 2)};\n`,
  );
}

// What each standard leaves in dist/: the proof that `--standard` took effect.
const BUILD_MARKERS: Record<Standard, { file: string; contains?: string }[]> = {
  web: [],
  scorm12: [{ file: 'imsmanifest.xml', contains: '<schemaversion>1.2' }],
  scorm2004: [{ file: 'imsmanifest.xml', contains: '<schemaversion>2004' }],
  cmi5: [{ file: 'cmi5.xml' }],
  xapi: [{ file: 'tincan.xml' }],
};

const ALL_MARKER_FILES = ['imsmanifest.xml', 'cmi5.xml', 'tincan.xml'];

function assertBuiltStandard(
  fixtureName: FixtureName,
  standard: Standard,
  distDir: string,
): void {
  const wrong = (detail: string): Error =>
    new Error(
      `[e2e globalSetup] ${fixtureName} built for "${standard}" but ${detail}.`,
    );

  const expected = BUILD_MARKERS[standard];
  for (const { file, contains } of expected) {
    const path = resolve(distDir, file);
    if (!existsSync(path)) throw wrong(`dist/${file} is missing`);
    if (contains && !readFileSync(path, 'utf-8').includes(contains))
      throw wrong(`dist/${file} does not contain "${contains}"`);
  }

  const expectedFiles = expected.map((m) => m.file);
  for (const file of ALL_MARKER_FILES) {
    if (!expectedFiles.includes(file) && existsSync(resolve(distDir, file)))
      throw wrong(`dist/ also holds ${file}`);
  }
}

async function buildVariant(
  fixtureName: FixtureName,
  standard: Standard,
): Promise<void> {
  const spec = FIXTURES[fixtureName];
  const dir = variantDir(fixtureName, standard);
  cpSync(spec.source, dir, {
    recursive: true,
    filter: (src) =>
      !src.includes(`${spec.source}/node_modules`) &&
      !src.includes(`${spec.source}/dist`) &&
      !src.endsWith('.zip'),
  });

  if (spec.overrides) {
    await applyOverrides(dir, spec.overrides);
  }

  await run(process.execPath, [TESSERA_CLI, 'export', '--standard', standard], {
    cwd: dir,
    timeout: 60_000,
  });

  assertBuiltStandard(fixtureName, standard, resolve(dir, 'dist'));
}

export default async function globalSetup(): Promise<void> {
  if (!existsSync(TESSERA_CLI)) {
    throw new Error(
      `[e2e globalSetup] tessera CLI not found at ${TESSERA_CLI}. Run \`pnpm install\` and \`pnpm build\` first.`,
    );
  }
  for (const spec of Object.values(FIXTURES)) {
    // Stale dist/ in source fixtures is harmless (no test reads it after the
    // refactor — assertions check variantDir(...)/dist instead) but cheap to wipe.
    rmSync(resolve(spec.source, 'dist'), { recursive: true, force: true });
  }
  // Wipe the entire variants tree so a previous run's orphans (e.g. from a
  // different fixture layout, or a fixture that was renamed/removed) don't
  // leak into this run. Cheaper than scanning for unexpected entries.
  rmSync(VARIANTS_ROOT, { recursive: true, force: true });
  mkdirSync(VARIANTS_ROOT, { recursive: true });

  // Lets every course under VARIANTS_ROOT resolve svelte and tessera-learn.
  symlinkSync(
    resolve(FIXTURES_ROOT, 'node_modules'),
    resolve(VARIANTS_ROOT, 'node_modules'),
    'dir',
  );

  const tasks = (Object.keys(FIXTURES) as FixtureName[]).flatMap((name) =>
    FIXTURES[name].standards.map((standard) => buildVariant(name, standard)),
  );
  await Promise.all(tasks);
}
