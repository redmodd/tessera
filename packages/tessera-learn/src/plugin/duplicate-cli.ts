import {
  chmodSync,
  copyFileSync,
  cpSync,
  existsSync,
  lstatSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { randomUUID } from 'node:crypto';
import { basename, dirname, isAbsolute, join, relative } from 'node:path';
import { setDefaultExportProperty } from './ast.js';
import { isInside } from './build-context.js';
import { createCourseDir, isDir, resolveCourse } from './course-root.js';
import { EXPORTS_DIR } from './export.js';
import { COURSE_CONFIG_FILE } from './manifest.js';
import { validateProjectName } from './project-name.js';

// A verbatim copy inherits the source's `id`; mint a fresh one so the duplicate
// is a distinct course (own storage key + LRS activity id).
function reidentifyCourse(courseRoot: string): void {
  const configPath = join(courseRoot, COURSE_CONFIG_FILE);
  const updated = setDefaultExportProperty(
    readFileSync(configPath, 'utf-8'),
    'id',
    `'urn:uuid:${randomUUID()}'`,
  );
  if (updated === null) {
    console.warn(
      `[tessera duplicate] Could not set a unique id in ${configPath}, so the copy shares the source's identity. Set a unique "id" in it manually.`,
    );
    return;
  }
  // The copy keeps the source's mode, which may be read-only.
  chmodSync(configPath, statSync(configPath).mode | 0o200);
  writeFileSync(configPath, updated);
}

// Generated/build artifacts that should never travel with a verbatim copy. The
// a11y throwaway build and Vite's cache live under node_modules, so they're
// already pruned by the node_modules skip; the rest are belt-and-suspenders.
// Tessera only writes them directly inside the course folder: deeper down, the
// same name is the author's own file (assets/widget/dist).
const SKIP_IN_ROOT = new Set([
  'dist',
  EXPORTS_DIR,
  'a11y-report.json',
  '.vite',
]);

function skip(srcDir: string, src: string): boolean {
  const relPath = relative(srcDir, src);
  return (
    basename(relPath) === 'node_modules' ||
    relPath.startsWith('.tessera') ||
    isRootArtifact(srcDir, src, relPath.toLowerCase())
  );
}

// On a case-insensitive disk, `Exports` is the same folder as `exports`.
function isRootArtifact(srcDir: string, src: string, name: string): boolean {
  if (!SKIP_IN_ROOT.has(name)) return false;
  const artifact = lstatSync(join(srcDir, name), { throwIfNoEntry: false });
  return artifact?.ino === lstatSync(src).ino;
}

function copyLink(src: string, dest: string): void {
  const target = readlinkSync(src);
  // Windows needs the type, and Node can only guess it once the target exists.
  // Junctions, unlike folder symlinks, need no privilege but must be absolute.
  const dirType = isAbsolute(target) ? 'junction' : 'dir';
  symlinkSync(target, dest, isDir(src) ? dirType : 'file');
}

// Whether `path`, or any folder on the way to it, is really in `dir`.
function passesThrough(dir: string, path: string): boolean {
  if (existsSync(path) && isInside(dir, realpathSync.native(path))) return true;
  const parent = dirname(path);
  return parent !== path && passesThrough(dir, parent);
}

// Links are copied as written, so one can break, reach another file or lead back
// to the source course. A link broken in both places is left alone.
function checkLink(
  src: string,
  dest: string,
  srcDir: string,
  destDir: string,
): void {
  if (!existsSync(src)) {
    if (!existsSync(dest)) return;
    throw new Error(
      `${src} is a broken link, but the same link in the copy would reach ${realpathSync.native(dest)}. Fix or remove it.`,
    );
  }
  const target = realpathSync.native(src);
  const expected = isInside(srcDir, target)
    ? join(destDir, relative(srcDir, target))
    : target;
  const text = readlinkSync(dest);
  // Not normalized: `src/../shared` needs the source course to exist.
  const named = isAbsolute(text) ? text : `${dirname(dest)}/${text}`;
  if (existsSync(dest) && !passesThrough(srcDir, named)) {
    const reached = realpathSync.native(dest);
    if (reached === expected) return;
    // The copy's config is a real file even when the source's is a link.
    if (
      reached === join(destDir, COURSE_CONFIG_FILE) &&
      target === realpathSync.native(join(srcDir, COURSE_CONFIG_FILE))
    ) {
      return;
    }
  }
  throw new Error(
    `${src} links to ${target}, but the same link in the copy would not work. Use a relative link to a file in the course, or an absolute link to one outside it. Build output and node_modules are not copied.`,
  );
}

// `tessera duplicate <source> <new>`: copy an existing course within the current
// workspace. Unlike `new`, there is no template stamping: only the config's `id`
// changes.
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
  const { courseRoot, workspaceRoot } = resolved;
  // A real path, so link targets can be compared with it.
  const srcDir = realpathSync.native(courseRoot);

  const created = createCourseDir(
    'duplicate',
    workspaceRoot,
    target,
    (courseDir) => {
      const destDir = realpathSync.native(courseDir);
      // cpSync keeps the source's mode only on folders it creates itself.
      chmodSync(destDir, statSync(srcDir).mode | 0o700);
      const configPath = join(srcDir, COURSE_CONFIG_FILE);
      const links: { src: string; dest: string }[] = [];
      cpSync(srcDir, destDir, {
        recursive: true,
        filter: (src, dest) => {
          if (src === configPath || skip(srcDir, src)) return false;
          if (!lstatSync(src).isSymbolicLink()) return true;
          copyLink(src, dest);
          links.push({ src, dest });
          return false;
        },
      });
      // Follows a link: the copy needs its own file to hold its own `id`.
      copyFileSync(configPath, join(destDir, COURSE_CONFIG_FILE));
      for (const { src, dest } of links) checkLink(src, dest, srcDir, destDir);
      reidentifyCourse(destDir);
    },
  );
  if (!created) return 1;

  const rel = `courses/${target}`;
  const srcRel = `courses/${basename(courseRoot)}`;
  console.log(
    `\nCreated ${rel} (duplicated from ${srcRel}).\n\n` +
      `Remember to update the title and any xapi activityId in ${rel}/course.config.js.\n\n` +
      `Next steps:\n  pnpm dev ${target}\n`,
  );
  return 0;
}
