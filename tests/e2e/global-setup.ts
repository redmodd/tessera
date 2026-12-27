import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { cpSync, existsSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  STANDARD_IDS,
  type StandardId,
} from '../../packages/tessera-learn/src/runtime/standards.js';

const execFileAsync = promisify(execFile);

const FIXTURES_ROOT = resolve(process.cwd(), 'tests/fixtures');
// Inside the fixtures workspace so its node_modules resolves from every variant.
export const VARIANTS_ROOT = resolve(FIXTURES_ROOT, '.e2e-variants');

interface FixtureSpec {
  // The folder in courses/, when it isn't the fixture's own name.
  course?: string;
  standards: readonly StandardId[];
  // Course-level settings for this variant. Keys are replaced whole, so
  // `completion` arrives without the fields of the mode it replaces.
  overrides?: Record<string, unknown>;
}

const FIXTURES = {
  free: {
    standards: STANDARD_IDS,
  },
  'custom-quiz': {
    standards: ['scorm12', 'scorm2004', 'cmi5', 'xapi'],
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
} satisfies Record<string, FixtureSpec>;

export type FixtureName = keyof typeof FIXTURES;

export function variantDir(fixture: FixtureName, standard: StandardId): string {
  return resolve(VARIANTS_ROOT, fixture, standard);
}

// pnpm doesn't hoist vite to the repo root.
export const VITE_BIN = resolve(FIXTURES_ROOT, 'node_modules/.bin/vite');

// Run with `node` directly; pnpm skips the .bin/tessera shim when dist isn't built at install time (CI builds after).
export const TESSERA_CLI = resolve(
  FIXTURES_ROOT,
  'node_modules/tessera-learn/dist/plugin/cli.js',
);

export function copyCourse(course: string, dir: string): void {
  cpSync(resolve(FIXTURES_ROOT, 'courses', course), dir, {
    recursive: true,
    filter: (src) => !/[\\/](node_modules|dist|exports)$/.test(src),
  });
}

export function tessera(cwd: string, ...args: string[]) {
  return execFileAsync(process.execPath, [TESSERA_CLI, ...args], {
    cwd,
    timeout: 60_000,
  });
}

// Importing and re-serializing rather than patching the source text: a regex has
// to guess where a setting's braces end, and patches the wrong span once that
// setting gains a nested object.
export async function applyOverrides(
  dir: string,
  overrides: Record<string, unknown>,
): Promise<void> {
  const configPath = resolve(dir, 'course.config.js');
  const base = (await import(pathToFileURL(configPath).href)).default;
  const merged = { ...base, ...overrides };
  writeFileSync(
    configPath,
    `export default ${JSON.stringify(merged, null, 2)};\n`,
  );
}

async function buildVariant(
  fixtureName: FixtureName,
  standard: StandardId,
): Promise<void> {
  const spec: FixtureSpec = FIXTURES[fixtureName];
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

  const tasks = (Object.keys(FIXTURES) as FixtureName[]).flatMap((name) =>
    FIXTURES[name].standards.map((standard) => buildVariant(name, standard)),
  );
  await Promise.all(tasks);
}
