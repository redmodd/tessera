import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

// Walk up from this module to the tessera-learn package root (the dir holding
// its package.json). Resolving by directory depth — resolve(dirname, '..', '..')
// — is brittle: tsdown may emit plugin code at dist/plugin/ or hoist it into a
// shared chunk at dist/, and those differ by one level. The package ships src/
// and styles/, so its package.json is the stable anchor for both.
export function resolvePackageRoot(): string {
  for (let up = import.meta.dirname; up !== dirname(up); up = dirname(up)) {
    const pkgPath = resolve(up, 'package.json');
    if (existsSync(pkgPath)) {
      try {
        const { name } = JSON.parse(readFileSync(pkgPath, 'utf-8'));
        if (name === 'tessera-learn') return up;
      } catch {
        // unreadable / non-JSON package.json — keep walking up
      }
    }
  }
  throw new Error('Could not find the tessera-learn package root.');
}
