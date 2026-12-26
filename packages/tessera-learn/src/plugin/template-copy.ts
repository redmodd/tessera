import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { errorMessage } from '../runtime/errors.js';

// npm's tarball packing strips/renames leading-dot files, so templates store
// them prefixed and we restore the dot on copy. (create-vite convention.)
const RENAME: Record<string, string> = {
  _gitignore: '.gitignore',
  _gitkeep: '.gitkeep',
};

// Text files get token substitution; everything else is copied byte-for-byte.
const TEXT = /\.(svelte|js|ts|json|css|md|html)$/;

function applyTokens(s: string, tokens: Record<string, string>): string {
  return s.replace(/__([A-Z_]+)__/g, (m, key) =>
    key in tokens ? tokens[key] : m,
  );
}

export function copyTemplate(
  srcDir: string,
  destDir: string,
  tokens: Record<string, string>,
): void {
  mkdirSync(destDir, { recursive: true });
  for (const entry of readdirSync(srcDir, { withFileTypes: true })) {
    const src = join(srcDir, entry.name);
    const dest = join(destDir, RENAME[entry.name] ?? entry.name);
    if (entry.isDirectory()) {
      copyTemplate(src, dest, tokens);
    } else if (TEXT.test(entry.name)) {
      writeFileSync(dest, applyTokens(readFileSync(src, 'utf-8'), tokens));
    } else {
      copyFileSync(src, dest);
    }
  }
}

// Files can't be removed from a read-only folder, and a copy keeps the source's
// modes.
function removeDir(dir: string): void {
  const unlock = (path: string): void => {
    chmodSync(path, 0o700);
    for (const entry of readdirSync(path, { withFileTypes: true })) {
      if (entry.isDirectory()) unlock(join(path, entry.name));
    }
  };
  unlock(dir);
  rmSync(dir, { recursive: true, force: true });
}

/**
 * Makes `dir` and runs `create` to fill it. Returns false after printing the error
 * if that path is taken or `create` throws, which also removes the folder.
 */
export function createDir(
  dir: string,
  prefix: string,
  taken: string,
  create: (dir: string) => void,
): boolean {
  // Not recursive, so it fails on an existing path: the cleanup below must only
  // ever delete a folder this run made.
  try {
    mkdirSync(dir);
  } catch (error) {
    const exists = (error as NodeJS.ErrnoException).code === 'EEXIST';
    console.error(prefix + (exists ? taken : errorMessage(error)));
    return false;
  }
  try {
    create(dir);
    return true;
  } catch (error) {
    console.error(prefix + errorMessage(error));
  }
  try {
    removeDir(dir);
  } catch (error) {
    console.error(
      `${prefix}Could not remove ${dir}, delete it before you retry: ${errorMessage(error)}`,
    );
  }
  return false;
}
