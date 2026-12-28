import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const SRC = join(import.meta.dirname, '../src');

it('starts no message with a prefix other than [tessera ...]', () => {
  const offenders = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.(ts|svelte)$/.test(file))
    .filter((file) => !file.includes('node_modules'))
    .flatMap((file) =>
      (
        readFileSync(join(SRC, file), 'utf8').match(
          /['"`]Tessera(?: [^\s:'"`]+)?:.*/g,
        ) ?? []
      ).map((message) => `${file}: ${message}`),
    );
  expect(offenders).toEqual([]);
});
