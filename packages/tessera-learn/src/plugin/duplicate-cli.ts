import { cpSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { basename, dirname, join } from 'node:path';
import { setDefaultExportProperty } from './ast.js';
import { resolveCourse } from './course-root.js';
import { COURSE_CONFIG_FILE } from './manifest.js';
import { validateProjectName } from './project-name.js';

// A verbatim copy inherits the source's `id`; mint a fresh one so the duplicate
// is a distinct course (own storage key + LRS activity id).
function reidentifyCourse(courseRoot: string): void {
  const configPath = join(courseRoot, COURSE_CONFIG_FILE);
  if (!existsSync(configPath)) return;
  const text = setDefaultExportProperty(
    readFileSync(configPath, 'utf-8'),
    'id',
    `'urn:uuid:${randomUUID()}'`,
  );
  if (text !== null) {
    writeFileSync(configPath, text);
    return;
  }
  console.warn(
    `[tessera duplicate] Could not set a unique id in ${configPath}, so the copy shares the source's identity. Add a unique "id" manually.`,
  );
}

// Generated/build artifacts that should never travel with a verbatim copy. The
// a11y throwaway build and Vite's cache live under node_modules, so they're
// already pruned by the node_modules skip; the rest are belt-and-suspenders.
// Tessera only writes them directly inside the course folder: deeper down, the
// same name is the author's own file (assets/widget/dist).
const SKIP_IN_ROOT = new Set(['dist', 'a11y-report.json', '.vite']);

function skip(srcPath: string, courseRoot: string): boolean {
  const name = basename(srcPath);
  if (name === 'node_modules') return true;
  if (dirname(srcPath) !== courseRoot) return false;
  return SKIP_IN_ROOT.has(name) || name.startsWith('.tessera');
}

// `tessera duplicate <source> <new>`: copy an existing course verbatim within
// the current workspace. Unlike `new`, there is no template stamping: the JS
// config (including its title) is copied untouched.
export function runDuplicate(
  source: string,
  target: string,
  cwd: string,
): number {
  const nameError = validateProjectName(target, 'Course name');
  if (nameError) {
    console.error(`[tessera duplicate] ${nameError}`);
    return 1;
  }

  const resolved = resolveCourse(cwd, source);
  if (!resolved.ok) {
    console.error(`[tessera duplicate] ${resolved.error}`);
    return 1;
  }
  const { courseRoot: srcDir, workspaceRoot } = resolved;

  const destDir = join(workspaceRoot, 'courses', target);
  if (existsSync(destDir)) {
    console.error(`[tessera duplicate] Course "${target}" already exists.`);
    return 1;
  }

  cpSync(srcDir, destDir, {
    recursive: true,
    filter: (src) => src === srcDir || !skip(src, srcDir),
  });
  reidentifyCourse(destDir);

  const rel = `courses/${target}`;
  const srcRel = `courses/${basename(srcDir)}`;
  console.log(
    `\nCreated ${rel} (duplicated from ${srcRel}).\n\n` +
      `Remember to update the title in ${rel}/course.config.js.\n\n` +
      `Next steps:\n  pnpm dev ${target}\n`,
  );
  return 0;
}
