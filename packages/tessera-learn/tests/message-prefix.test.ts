import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const SRC = join(import.meta.dirname, '../src');

it('starts no message with an old `Tessera:` prefix', () => {
  const offenders = globSync('**/*.{ts,svelte}', { cwd: SRC }).flatMap((file) =>
    (
      readFileSync(join(SRC, file), 'utf8').match(
        /['"`]Tessera(?: [^\s:'"`]+)?:.*/g,
      ) ?? []
    ).map((message) => `${file}: ${message}`),
  );
  expect(offenders).toEqual([]);
});
