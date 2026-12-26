import { existsSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join, resolve } from 'node:path';
import { createCourseDir, findWorkspaceRoot } from './course-root.js';
import { validateProjectName, toTitleCase } from './project-name.js';
import { copyTemplate } from './template-copy.js';
import { PACKAGE_ROOT } from './package-root.js';

// `tessera new <name>`: stamp a new course into courses/<name> inside the
// current workspace. No install step: the workspace already owns the deps.
export function runNew(name: string, cwd: string): number {
  const nameError = validateProjectName(name, 'Course name');
  if (nameError) {
    console.error(`[tessera new] ${nameError}`);
    return 1;
  }

  const workspaceRoot = findWorkspaceRoot(resolve(cwd));
  if (!workspaceRoot) {
    console.error(
      '[tessera new] Not inside a Tessera workspace. Run this from a workspace (a directory with a `courses/` folder).',
    );
    return 1;
  }

  const courseDir = join(workspaceRoot, 'courses', name);
  if (existsSync(courseDir)) {
    console.error(`[tessera new] Course "${name}" already exists.`);
    return 1;
  }

  const templateDir = join(PACKAGE_ROOT, 'templates', 'course');
  const created = createCourseDir('new', courseDir, () =>
    copyTemplate(templateDir, courseDir, {
      PROJECT_TITLE: toTitleCase(name),
      COURSE_ID: `urn:uuid:${randomUUID()}`,
    }),
  );
  if (!created) return 1;

  console.log(
    `\nCreated courses/${name}.\n\nNext steps:\n  pnpm dev ${name}\n`,
  );
  return 0;
}
