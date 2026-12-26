import { describe, it, expect, beforeEach } from 'vitest';
import { mkdirSync, renameSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  resolveCourse,
  findWorkspaceRoot,
  type ResolveResult,
} from '../src/plugin/course-root.js';
import { makeWorkspace } from './helpers.js';

let ws: string;

function errorOf(result: ResolveResult): string {
  expect(result.ok).toBe(false);
  return result.ok ? '' : result.error;
}

beforeEach(() => {
  ws = makeWorkspace(['getting-started', 'advanced']);
});

describe('findWorkspaceRoot', () => {
  it('finds the nearest ancestor containing courses/', () => {
    expect(findWorkspaceRoot(ws)).toBe(ws);
    expect(findWorkspaceRoot(join(ws, 'courses', 'getting-started'))).toBe(ws);
    expect(
      findWorkspaceRoot(join(ws, 'courses', 'getting-started', 'pages')),
    ).toBe(ws);
  });

  it('returns null when no workspace is found', () => {
    expect(findWorkspaceRoot(tmpdir())).toBeNull();
  });
});

describe('the course list hint', () => {
  it('lists sorted course names that contain a course.config.js', () => {
    expect(errorOf(resolveCourse(ws))).toContain(
      'Available courses:\n  advanced\n  getting-started',
    );
  });

  it('lists a course whose folder is a symlink', () => {
    const real = join(ws, 'real');
    const course = join(ws, 'courses', 'advanced');
    renameSync(course, real);
    symlinkSync(real, course, 'junction');
    expect(errorOf(resolveCourse(ws))).toContain(
      'Available courses:\n  advanced\n  getting-started',
    );
  });

  it('ignores directories without a course.config.js or pages/', () => {
    mkdirSync(join(ws, 'courses', 'shared-assets'), { recursive: true });
    writeFileSync(join(ws, 'courses', 'README.md'), '# courses');
    const error = errorOf(resolveCourse(ws));
    expect(error).not.toContain('shared-assets');
    expect(error).not.toContain('README');
    expect(error).not.toContain('Skipped');
  });

  it('flags a directory that has pages/ but no course.config.js', () => {
    mkdirSync(join(ws, 'courses', 'half-built', 'pages'), { recursive: true });
    const error = errorOf(resolveCourse(ws));
    expect(error).toContain(
      'Skipped (missing course.config.js):\n  courses/half-built',
    );
    expect(error).not.toContain('  half-built\n');
  });

  it('lists a course whose folder name cannot be used apart, with the reason', () => {
    const mixed = makeWorkspace(['Intro', 'my course', 'advanced']);
    const error = errorOf(resolveCourse(mixed));
    expect(error).toContain('Available courses:\n  advanced\nSkipped');
    expect(error).toContain('  courses/Intro: the name must be lowercase');
    expect(error).toContain('  courses/my course: the name may only contain');
  });

  it('offers only names that resolveCourse accepts', () => {
    const mixed = makeWorkspace(['Intro', '_draft', 'advanced', 'v1.2']);
    const listed = errorOf(resolveCourse(mixed))
      .split('Available courses:\n')[1]
      .split('\nSkipped')[0]
      .split('\n')
      .map((line) => line.trim());
    expect(listed).toEqual(['advanced', 'v1.2']);
    for (const name of listed) expect(resolveCourse(mixed, name).ok).toBe(true);
  });

  it('gives the reason when no course has a usable name', () => {
    const error = errorOf(resolveCourse(makeWorkspace(['Intro'])));
    expect(error).toContain('No courses found.');
    expect(error).toContain('courses/Intro: the name must be lowercase');
  });
});

describe('resolveCourse', () => {
  it('resolves cwd as the course root when it holds course.config.js (no name)', () => {
    const cwd = join(ws, 'courses', 'getting-started');
    const result = resolveCourse(cwd);
    expect(result).toEqual({
      ok: true,
      courseRoot: cwd,
      workspaceRoot: ws,
    });
  });

  it('resolves the course a deeper folder belongs to (no name)', () => {
    const courseRoot = join(ws, 'courses', 'getting-started');
    const deep = join(courseRoot, 'pages', '01-intro');
    mkdirSync(deep, { recursive: true });
    for (const cwd of [join(courseRoot, 'pages'), deep]) {
      expect(resolveCourse(cwd)).toEqual({
        ok: true,
        courseRoot,
        workspaceRoot: ws,
      });
    }
  });

  it('still asks for a name in courses/ and in folders outside a course', () => {
    const solo = makeWorkspace(['solo']);
    for (const folder of ['courses', 'courses/notes', 'shared/images']) {
      const cwd = join(solo, folder);
      mkdirSync(cwd, { recursive: true });
      expect(errorOf(resolveCourse(cwd))).toContain('No course specified.');
    }
  });

  it('resolves a named course from the workspace root', () => {
    const result = resolveCourse(ws, 'advanced');
    expect(result).toEqual({
      ok: true,
      courseRoot: join(ws, 'courses', 'advanced'),
      workspaceRoot: ws,
    });
  });

  it('lets a name argument win even when cwd is itself a course', () => {
    const cwd = join(ws, 'courses', 'getting-started');
    const result = resolveCourse(cwd, 'advanced');
    expect(result).toEqual({
      ok: true,
      courseRoot: join(ws, 'courses', 'advanced'),
      workspaceRoot: ws,
    });
  });

  it('errors and lists available courses when a named course does not exist', () => {
    const error = errorOf(resolveCourse(ws, 'missing'));
    expect(error).toContain('missing');
    expect(error).toContain('advanced');
    expect(error).toContain('getting-started');
  });

  it('explains how to name a course only when no name is given', () => {
    const howToName = 'Name one (`pnpm <command> <course>`)';
    expect(errorOf(resolveCourse(ws))).toContain(howToName);
    expect(errorOf(resolveCourse(ws, 'missing'))).not.toContain(howToName);
  });

  it('only suggests creating a course when the workspace has none', () => {
    expect(errorOf(resolveCourse(makeWorkspace([])))).toBe(
      'No course specified.\nNo courses found. Create one with `pnpm tessera new <name>`.',
    );
  });

  it('does not change meaning at the workspace root as courses are added', () => {
    // A bare command from the workspace root errors with one course...
    const one = makeWorkspace(['solo']);
    expect(resolveCourse(one).ok).toBe(false);
    // ...and still errors with two — never silently picks a course.
    expect(resolveCourse(ws).ok).toBe(false);
  });

  it('rejects a path-traversing or otherwise invalid course name before resolving', () => {
    for (const name of ['../advanced', 'Bad/Name']) {
      expect(resolveCourse(ws, name)).toEqual({
        ok: false,
        error: expect.stringContaining('Invalid course name'),
      });
    }
  });

  it('errors when a name is given but cwd is not inside a workspace', () => {
    const result = resolveCourse(tmpdir(), 'getting-started');
    expect(result.ok).toBe(false);
  });

  it('surfaces a malformed course in the hint instead of silently dropping it', () => {
    mkdirSync(join(ws, 'courses', 'half-built', 'pages'), { recursive: true });
    const error = errorOf(resolveCourse(ws, 'half-built'));
    expect(error).toContain('half-built');
    expect(error).toContain('course.config.js');
  });
});
