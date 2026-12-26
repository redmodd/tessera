import { existsSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { validateProjectName } from './project-name.js';
import { COURSE_CONFIG_FILE } from './manifest.js';
import { createDir } from './template-copy.js';

export interface ResolvedCourse {
  ok: true;
  courseRoot: string;
  workspaceRoot: string;
}

export type ResolveResult = ResolvedCourse | { ok: false; error: string };

export function isDir(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

function isCourse(dir: string): boolean {
  return existsSync(join(dir, COURSE_CONFIG_FILE));
}

// A workspace is the nearest ancestor holding a courses/ directory. The walk
// includes the starting dir, so the workspace root resolves to itself.
export function findWorkspaceRoot(cwd: string): string | null {
  for (let dir = resolve(cwd); ; dir = dirname(dir)) {
    if (isDir(join(dir, 'courses'))) return dir;
    const parent = dirname(dir);
    if (parent === dir) return null;
  }
}

/** `createDir` for `courses/<name>`. */
export function createCourseDir(
  command: string,
  workspaceRoot: string,
  name: string,
  create: (courseDir: string) => void,
): boolean {
  return createDir(
    join(workspaceRoot, 'courses', name),
    `[tessera ${command}] `,
    `Course "${name}" already exists.`,
    create,
  );
}

function scanCourses(workspaceRoot: string): {
  courses: string[];
  malformed: string[];
  misnamed: string[];
} {
  const coursesDir = join(workspaceRoot, 'courses');
  const courses: string[] = [];
  const malformed: string[] = [];
  const misnamed: string[] = [];
  try {
    for (const name of readdirSync(coursesDir)) {
      const dir = join(coursesDir, name);
      if (isCourse(dir)) {
        (validateProjectName(name) ? misnamed : courses).push(name);
      } else if (isDir(join(dir, 'pages'))) malformed.push(name);
    }
  } catch {
    return { courses, malformed, misnamed };
  }
  return {
    courses: courses.sort(),
    malformed: malformed.sort(),
    misnamed: misnamed.sort(),
  };
}

const NOT_A_WORKSPACE =
  'Not inside a Tessera workspace: no `courses/` directory was found at or above the current directory.';

function malformedHint(malformed: string[]): string {
  if (malformed.length === 0) return '';
  return (
    `\nSkipped (missing course.config.js):\n` +
    malformed.map((c) => `  courses/${c}`).join('\n')
  );
}

function misnamedHint(misnamed: string[]): string {
  if (misnamed.length === 0) return '';
  return (
    `\nSkipped (rename the folder to use it as a course name):\n` +
    misnamed
      .map((c) => `  courses/${c}: ${validateProjectName(c, 'the name')}`)
      .join('\n')
  );
}

function listHint(workspaceRoot: string, howToName = ''): string {
  const { courses, malformed, misnamed } = scanCourses(workspaceRoot);
  const skipped = malformedHint(malformed) + misnamedHint(misnamed);
  if (courses.length === 0) {
    return (
      '\nNo courses found. Create one with `pnpm tessera new <name>`.' + skipped
    );
  }
  return (
    `${howToName}\nAvailable courses:\n${courses.map((c) => `  ${c}`).join('\n')}` +
    skipped
  );
}

// A name argument always wins; otherwise the cwd must be a course or lie inside
// one. At the workspace root and in courses/ the command asks for a name: there
// is deliberately no "single course → use it implicitly" rule, so a bare command
// never changes meaning when a second course is added.
export function resolveCourse(cwd: string, name?: string): ResolveResult {
  const here = resolve(cwd);

  if (name) {
    const nameError = validateProjectName(name, 'the name');
    if (nameError) {
      return {
        ok: false,
        error: `Invalid course name "${name}": ${nameError}.`,
      };
    }
    const workspaceRoot = findWorkspaceRoot(here);
    if (!workspaceRoot) return { ok: false, error: NOT_A_WORKSPACE };
    const courseRoot = join(workspaceRoot, 'courses', name);
    if (!isCourse(courseRoot)) {
      return {
        ok: false,
        error: `Course "${name}" not found in courses/.${listHint(workspaceRoot)}`,
      };
    }
    return { ok: true, courseRoot, workspaceRoot };
  }

  const workspaceRoot = findWorkspaceRoot(here);
  for (let dir = here; ; dir = dirname(dir)) {
    if (isCourse(dir)) {
      return {
        ok: true,
        courseRoot: dir,
        workspaceRoot: workspaceRoot ?? dirname(dirname(dir)),
      };
    }
    const parent = dirname(dir);
    if (dir === workspaceRoot || parent === workspaceRoot || parent === dir) {
      break;
    }
  }

  if (!workspaceRoot) return { ok: false, error: NOT_A_WORKSPACE };
  return {
    ok: false,
    error:
      'No course specified.' +
      listHint(
        workspaceRoot,
        ' Name one (`pnpm <command> <course>`), or run `npx tessera <command>` from inside its folder.',
      ),
  };
}
