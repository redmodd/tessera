import { findPackageJSON } from 'node:module';
import { dirname } from 'node:path';

// Not a fixed depth: tsdown may emit this code at dist/plugin/ or in a shared
// chunk at dist/.
export function resolvePackageRoot(): string {
  return dirname(findPackageJSON(import.meta.url)!);
}
