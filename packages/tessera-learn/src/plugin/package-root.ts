import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

// Not a fixed depth: tsdown may emit this code at dist/plugin/ or in a shared
// chunk at dist/. Not findPackageJSON: on Windows it returns a `\\?\` path,
// which Vite can't import.
let root = import.meta.dirname;
while (!existsSync(join(root, 'package.json'))) root = dirname(root);

export const PACKAGE_ROOT = root;
