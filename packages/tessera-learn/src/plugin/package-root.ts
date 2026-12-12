import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

// Walk up to package.json: tsdown may emit this code at dist/plugin/ or in a
// shared chunk at dist/, so the depth varies.
export function resolvePackageRoot(): string {
  for (let up = import.meta.dirname; up !== dirname(up); up = dirname(up)) {
    if (existsSync(resolve(up, 'package.json'))) return up;
  }
  throw new Error('Could not find the tessera-learn package root.');
}
