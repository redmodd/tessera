import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import {
  cpSync,
  existsSync,
  mkdirSync,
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
  // The folder in courses/, when it isn't the fixture's own name.
  course?: string;
  standards: readonly Standard[];
  // Course-level settings for this variant. Keys are replaced whole, so
  // `completion` arrives without the fields of the mode it replaces.
  overrides?: Record<string, unknown>;
}

const FIXTURES: Record<FixtureName, FixtureSpec> = {
  free: {
    standards: ['web', 'scorm12', 'scorm2004', 'cmi5', 'xapi'],
  },
  'custom-quiz': {
    standards: ['scorm12', 'scorm2004', 'cmi5', 'xapi'],
  },
  'custom-layout': {
    standards: ['web'],
  },
  'broken-page': {
    standards: ['web'],
  },
  // Its own fixture, not extra pages in `free`: cmi.core.score.raw is the
  // course score, so adding graded quizzes to `free` would change what every
  // existing roundtrip assertion there sees.
  'completion-quiz': {
    course: 'free',
    standards: ['scorm2004'],
    overrides: { completion: { mode: 'quiz' } },
  },
  'quiz-timing': {
    standards: ['scorm12', 'scorm2004', 'cmi5', 'xapi'],
  },
  'standalone-weight': {
    standards: ['scorm12', 'scorm2004', 'cmi5'],
  },
  'page-weight': {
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

export function copyCourse(course: string, dir: string): void {
  cpSync(resolve(FIXTURES_ROOT, 'courses', course), dir, {
    recursive: true,
    filter: (src) => !/[\\/](node_modules|dist)$|\.zip$/.test(src),
  });
}

export function tessera(cwd: string, ...args: string[]) {
  return execFileAsync(process.execPath, [TESSERA_CLI, ...args], {
    cwd,
    timeout: 60_000,
  });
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

async function buildVariant(
  fixtureName: FixtureName,
  standard: Standard,
): Promise<void> {
  const spec = FIXTURES[fixtureName];
  const dir = variantDir(fixtureName, standard);
  copyCourse(spec.course ?? fixtureName, dir);

  if (spec.overrides) {
    await applyOverrides(dir, spec.overrides);
  }

  await tessera(dir, 'export', '--standard', standard);
}

export default async function globalSetup(): Promise<void> {
  if (!existsSync(TESSERA_CLI)) {
    throw new Error(
      `[e2e globalSetup] tessera CLI not found at ${TESSERA_CLI}. Run \`pnpm install\` and \`pnpm build\` first.`,
    );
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
