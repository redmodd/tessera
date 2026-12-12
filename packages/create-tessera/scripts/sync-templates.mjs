// Copy the canonical course templates from tessera-learn into create-tessera so
// the scaffolder can stamp the first course without reading another package at
// scaffold time (create-tessera runs via npx before any install). The copies are
// gitignored — tessera-learn is the single source of record; this is the sync.
import { cpSync, rmSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const createTesseraRoot = resolve(import.meta.dirname, '..');
const tesseraLearnRoot = resolve(createTesseraRoot, '..', 'tessera-learn');

const src = resolve(tesseraLearnRoot, 'templates', 'course');
const dest = resolve(createTesseraRoot, 'templates', 'course');
rmSync(dest, { recursive: true, force: true });
mkdirSync(dirname(dest), { recursive: true });
cpSync(src, dest, { recursive: true });
console.log('[sync-templates] course → templates/course');
