import { execSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { resolve, join } from 'node:path';
import { parseCliArgs, wantsHelp } from 'tessera-learn/cli-args';
import { validateProjectName, toTitleCase } from 'tessera-learn/project-name';
import { copyTemplate } from 'tessera-learn/template-copy';
// Outside this package, so it exists only in the repo: the build inlines it.
import { packageManager } from '../../../package.json';

const PKG_ROOT = resolve(import.meta.dirname, '..');

// The first course every workspace ships with. `tessera new <name>` adds more.
const SEED_COURSE = 'starter-course';

const USAGE = `Usage: create-tessera <workspace-name>

Scaffold a new Tessera workspace (a home for many courses).

Options:
  --help, -h          Show this help

Examples:
  pnpm create tessera@latest my-courses

Add more courses to an existing workspace from its root:
  pnpm tessera new <name>

To update the framework, read the changelog first:
  https://github.com/redmodd/tessera/blob/main/packages/tessera-learn/CHANGELOG.md
Then bump the dependency from the workspace root:
  pnpm add tessera-learn@latest
`;

type ParseResult =
  { help: true } | { error: string } | { projectName?: string };

export function parseArgs(argv: string[]): ParseResult {
  if (wantsHelp(argv)) return { help: true };
  const parsed = parseCliArgs(argv, { maxPositionals: 1 });
  if ('error' in parsed) return { error: parsed.error };
  return { projectName: parsed.positionals[0] };
}

// __UPPER__ delimiters can't collide with Svelte `{...}` or JS `${...}`;
// copyTemplate (shared with `tessera new`) matches them by bare name.
type Tokens = Record<string, string>;

// Scaffold the workspace shell, then stamp the first course under courses/.
function scaffold(dir: string, tokens: Tokens) {
  // The AGENTS.md pointer lives only at the workspace root: `tessera new` never
  // stamps one per course, and its @-import path resolves to node_modules only
  // from here.
  copyTemplate(resolve(PKG_ROOT, 'templates/workspace'), dir, tokens);

  copyTemplate(
    resolve(PKG_ROOT, 'dist/course'),
    join(dir, 'courses', SEED_COURSE),
    tokens,
  );
}

// npm, not fetch, so the user's .npmrc registry and proxy settings apply.
function latestFramework(): Tokens {
  const latest = JSON.parse(
    execSync(
      'npm view tessera-learn@latest version peerDependencies.svelte --json --fetch-retries=0',
      { encoding: 'utf-8', stdio: 'pipe', timeout: 30_000 },
    ),
  );
  return {
    TESSERA_VERSION: latest.version,
    SVELTE_VERSION: latest['peerDependencies.svelte'],
  };
}

function fail(message: string): never {
  process.stderr.write(`Error: ${message}\n\n`);
  process.stderr.write(USAGE);
  process.exit(1);
}

function main() {
  const result = parseArgs(process.argv.slice(2));

  if ('help' in result) {
    process.stdout.write(USAGE);
    process.exit(0);
  }

  if ('error' in result) fail(result.error);

  const name = result.projectName;
  if (!name) {
    process.stderr.write(USAGE);
    process.exit(1);
  }

  const nameError = validateProjectName(name);
  if (nameError) fail(nameError);

  const projectDir = resolve(name);

  if (existsSync(projectDir)) {
    process.stderr.write(`Error: directory "${name}" already exists\n`);
    process.exit(1);
  }

  let framework: Tokens;
  try {
    framework = latestFramework();
  } catch (error) {
    process.stderr.write(
      `Error: could not look up the latest tessera-learn version on npm. Check your connection and try again.\n\n${(error as Error).message}\n`,
    );
    process.exit(1);
  }

  scaffold(projectDir, {
    ...framework,
    PROJECT_NAME: name,
    PROJECT_TITLE: toTitleCase(SEED_COURSE),
    COURSE_ID: `urn:uuid:${randomUUID()}`,
    PACKAGE_MANAGER: packageManager,
  });

  process.stdout.write(
    `\nCreated workspace ${name}.\n\n` +
      `Next steps:\n  cd ${name}\n  pnpm install\n  pnpm dev ${SEED_COURSE}\n\n` +
      `Add another course:\n  pnpm tessera new <name>\n`,
  );
}

// Only run the CLI when invoked as the entry point. Importing this module
// (e.g. from unit tests) returns the helpers without triggering main().
if (import.meta.main) {
  main();
}
