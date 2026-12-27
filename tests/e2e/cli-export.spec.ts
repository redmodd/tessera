import { test, expect } from '@playwright/test';
import { existsSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { VARIANTS_ROOT, copyCourse, tessera } from './global-setup.js';

test.describe('Export: a source a plugin saves during the build', () => {
  const page = 'pages/03-assessment/02-graded-quiz/quiz.svelte';
  const save = `appendFileSync('${page}', '<p>Saved during the build</p>');`;
  let projectDir: string;

  test.afterEach(() => {
    rmSync(projectDir, { recursive: true, force: true });
  });

  function exportSavingFrom(name: string, hook: string) {
    projectDir = resolve(VARIANTS_ROOT, name);
    copyCourse('free', projectDir);
    writeFileSync(
      resolve(projectDir, 'tessera.config.js'),
      `import { appendFileSync } from 'node:fs';

export default { plugins: [{ name: 'save-during-build', ${hook} }] };
`,
    );
    return tessera(projectDir, 'export', '--standard', 'cmi5');
  }

  test('fails the export and writes no package when the save follows validation', async () => {
    await expect(
      exportSavingFrom(
        'saved-mid-build',
        `transform(_code, id) { if (id.endsWith('${page}')) ${save} }`,
      ),
    ).rejects.toMatchObject({
      stderr: expect.stringContaining(
        `1 file(s) changed during the build, after validation: ${page}.`,
      ),
    });
    expect(existsSync(resolve(projectDir, 'dist'))).toBe(false);
    expect(existsSync(resolve(projectDir, 'exports'))).toBe(false);
  });

  test('validates and packages a save made in buildStart', async () => {
    await exportSavingFrom('saved-in-build-start', `buildStart() { ${save} }`);

    expect(existsSync(resolve(projectDir, 'dist', 'index.html'))).toBe(true);
    expect(readdirSync(resolve(projectDir, 'exports'))).toEqual([
      expect.stringMatching(/\.zip$/),
    ]);
  });
});
