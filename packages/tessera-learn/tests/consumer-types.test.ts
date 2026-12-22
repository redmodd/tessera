import { expect, it } from 'vitest';
import { resolve } from 'node:path';
import ts from 'typescript';

it('type-checks in a project that does not load vite/client', () => {
  const program = ts.createProgram(
    [resolve(import.meta.dirname, '../src/index.ts')],
    {
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      target: ts.ScriptTarget.ESNext,
      strict: true,
      noEmit: true,
      skipLibCheck: true,
      types: [],
    },
  );
  const messages = ts
    .getPreEmitDiagnostics(program)
    .map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n'));
  expect(messages).toEqual([]);
}, 30_000);
