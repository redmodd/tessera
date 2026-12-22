import { expect, it } from 'vitest';
import { resolve } from 'node:path';
import ts from 'typescript';

it.each([
  { project: 'does not load vite/client', types: [], skipLibCheck: true },
  {
    project: 'loads vite/client and checks library types',
    types: ['vite/client'],
    skipLibCheck: false,
  },
])(
  'type-checks in a project that $project',
  ({ types, skipLibCheck }) => {
    const program = ts.createProgram(
      [resolve(import.meta.dirname, '../src/index.ts')],
      {
        module: ts.ModuleKind.ESNext,
        moduleResolution: ts.ModuleResolutionKind.Bundler,
        target: ts.ScriptTarget.ESNext,
        strict: true,
        noEmit: true,
        skipLibCheck,
        types,
      },
    );
    const messages = ts
      .getPreEmitDiagnostics(program)
      .map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n'));
    expect(messages).toEqual([]);
  },
  30_000,
);
