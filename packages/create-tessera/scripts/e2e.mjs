// End-to-end check: scaffold a workspace, install the *local* tessera-learn,
// then validate and build it under every export standard, asserting each one
// produces output. This is what proves the on-disk template is a real,
// installable, validatable, buildable project — not just text.
//
// tessera-learn is packed from this repo and installed over the scaffolded
// version pin, so the e2e validates the in-repo framework regardless of what is
// published (and works on an unpublished version bump). pnpm 10 no longer links
// workspace packages across a semver range by default, which is why we pack.
import { execSync } from 'node:child_process';
import { mkdtempSync, existsSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const PKG_ROOT = resolve(import.meta.dirname, '..');
const REPO_ROOT = resolve(PKG_ROOT, '..', '..');
const CLI = join(PKG_ROOT, 'dist', 'index.js');
// The scaffolded seed course. Its content (course.config.js, dist/, exports/)
// lives under courses/<seed>/; the npm scripts run from the workspace root.
const SEED_COURSE = 'starter-course';
// Packaged standards write a manifest into dist/ and a zip into
// exports/; web just emits the static dist/.
const MANIFEST = {
  scorm12: 'imsmanifest.xml',
  scorm2004: 'imsmanifest.xml',
  cmi5: 'cmi5.xml',
  xapi: 'tincan.xml',
};
const STANDARDS = ['web', ...Object.keys(MANIFEST)];

function run(cmd, cwd) {
  console.log(`\n$ ${cmd}\n  (cwd: ${cwd})`);
  execSync(cmd, { cwd, stdio: 'inherit' });
}

function assertExport(projectDir, standard) {
  const dist = join(projectDir, 'dist');
  if (!existsSync(dist) || readdirSync(dist).length === 0) {
    throw new Error(`[${standard}] expected non-empty dist/ after export`);
  }
  if (standard === 'web') return;
  if (!existsSync(join(dist, MANIFEST[standard]))) {
    throw new Error(`[${standard}] expected ${MANIFEST[standard]} in dist/`);
  }
  const exportsDir = join(projectDir, 'exports');
  if (
    !existsSync(exportsDir) ||
    !readdirSync(exportsDir).some((f) => f.endsWith('.zip'))
  ) {
    throw new Error(`[${standard}] expected a packaged .zip in exports/`);
  }
  // Every standard writes the same zip name, so a leftover would satisfy the
  // next standard's check.
  rmSync(exportsDir, { recursive: true });
}

// Build the CLI and the framework, then pack the framework to a temp dir.
run('pnpm --filter create-tessera build', REPO_ROOT);
run('pnpm --filter tessera-learn build', REPO_ROOT);

const packDir = mkdtempSync(join(tmpdir(), 'tessera-pack-'));
run(
  `pnpm --filter tessera-learn pack --pack-destination "${packDir}"`,
  REPO_ROOT,
);
const tgz = readdirSync(packDir).find((f) => /^tessera-learn-.*\.tgz$/.test(f));
if (!tgz) {
  throw new Error(`no tessera-learn tarball produced in ${packDir}`);
}
const tarball = join(packDir, tgz);
console.log(`\nLocal tessera-learn tarball: ${tarball}`);

const work = mkdtempSync(join(tmpdir(), 'tessera-e2e-'));
const name = 'e2e-workspace';
const projectDir = join(work, name);
const courseDir = join(projectDir, 'courses', SEED_COURSE);

run(`node "${CLI}" ${name}`, work);
// Installs the tarball as tessera-learn (overriding the registry pin) plus the
// registry devDeps in one shot, into the workspace's single node_modules.
run(`npm install "${tarball}"`, projectDir);

for (const standard of STANDARDS) {
  run(`npm run validate -- ${SEED_COURSE} --standard ${standard}`, projectDir);
  run(`npm run export -- ${SEED_COURSE} --standard ${standard}`, projectDir);
  assertExport(courseDir, standard);
  console.log(`\n✓ ${standard}: validated and built`);
}

console.log(
  '\nThe scaffolded course validated and built across every export standard.',
);
