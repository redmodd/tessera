import { relative, sep } from 'node:path';

/** `path.relative()` with `/` separators on every OS, for paths shown to the author. */
export function relativePath(from: string, to: string): string {
  return relative(from, to).replaceAll(sep, '/');
}
