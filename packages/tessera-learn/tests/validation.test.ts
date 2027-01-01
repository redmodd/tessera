import { describe, it, expect, beforeEach } from 'vitest';
import { mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { validateCourse } from './validation-text.js';
import { readCourseConfig } from '../src/plugin/manifest.js';
import { STANDARD_IDS } from '../src/runtime/standards.js';
import { tempDir, titledPage } from './helpers.js';

let testRoot: string;

function writeConfig(root: string, content: string): void {
  writeFileSync(resolve(root, 'course.config.js'), content, 'utf-8');
}

function writeStandardConfig(standard: string): void {
  writeConfig(
    testRoot,
    `export default {
  title: "Test",
  navigation: { mode: "free" },
  completion: { mode: "percentage" },
  scoring: { passingScore: 70 },
  export: { standard: "${standard}" },
};`,
  );
}

function mkdirp(...parts: string[]): void {
  mkdirSync(join(...parts), { recursive: true });
}

function writeFile(root: string, relPath: string, content: string): void {
  const fullPath = resolve(root, relPath);
  mkdirSync(resolve(fullPath, '..'), { recursive: true });
  writeFileSync(fullPath, content, 'utf-8');
}

/** Create a minimal valid project structure */
function createValidProject(root: string): void {
  writeConfig(
    root,
    `export default {
  title: "Test Course",
  id: "urn:uuid:test-course",
  language: "en",
  navigation: { mode: "free" },
  completion: { mode: "percentage", percentageThreshold: 100 },
  scoring: { passingScore: 70 },
  export: { standard: "web" },
};`,
  );
  mkdirp(root, 'assets');
  mkdirp(root, 'pages', '01-section', '01-lesson');
  writeFile(
    root,
    'pages/01-section/_meta.js',
    'export default { title: "Section" };',
  );
  writeFile(
    root,
    'pages/01-section/01-lesson/_meta.js',
    'export default { title: "Lesson" };',
  );
  writeFile(
    root,
    'pages/01-section/01-lesson/page.svelte',
    titledPage('<h1>Hello</h1>'),
  );
}

function writeGradedPage(
  root: string,
  name: string,
  fields = '',
  body = '',
): void {
  writeFile(
    root,
    `pages/01-section/01-lesson/${name}.svelte`,
    `<script module>
export const pageConfig = { title: "${name}", graded: true${fields ? `, ${fields}` : ''} };
</script>
<h1>${name}</h1>
${body}`,
  );
}

beforeEach(() => {
  testRoot = tempDir();
});

// ---- Config Validation ----

describe('config validation', () => {
  it('errors when course.config.js is missing', () => {
    const { errors } = validateCourse(testRoot);
    expect(errors).toEqual(['course.config.js: not found in course root']);
  });

  it('reports only the missing course.config.js beside a broken course.runtime.js', () => {
    writeFile(testRoot, 'course.runtime.js', 'export default {');
    const { errors } = validateCourse(testRoot);
    expect(errors).toEqual(['course.config.js: not found in course root']);
  });

  it('passes with valid config', () => {
    createValidProject(testRoot);
    const { errors, warnings } = validateCourse(testRoot);
    expect(errors).toHaveLength(0);
    expect(warnings).toHaveLength(0);
  });

  it('warns when a web course has no id', () => {
    createValidProject(testRoot);
    writeConfig(
      testRoot,
      `export default {
  title: "Test",
  language: "en",
  navigation: { mode: "free" },
  completion: { mode: "percentage" },
  scoring: { passingScore: 70 },
  export: { standard: "web" },
};`,
    );
    const { warnings } = validateCourse(testRoot);
    expect(warnings).toContainEqual(expect.stringContaining('no "id" set'));
  });

  it('does not warn about a missing id for SCORM exports', () => {
    createValidProject(testRoot);
    writeConfig(
      testRoot,
      `export default {
  title: "Test",
  language: "en",
  navigation: { mode: "free" },
  completion: { mode: "percentage" },
  scoring: { passingScore: 70 },
  export: { standard: "scorm12" },
};`,
    );
    const { warnings } = validateCourse(testRoot);
    expect(warnings).not.toContainEqual(expect.stringContaining('no "id" set'));
  });

  it('warns about a missing id when --standard overrides SCORM to web', () => {
    createValidProject(testRoot);
    writeConfig(
      testRoot,
      `export default {
  title: "Test",
  language: "en",
  navigation: { mode: "free" },
  completion: { mode: "percentage" },
  scoring: { passingScore: 70 },
  export: { standard: "scorm12" },
};`,
    );
    expect(validateCourse(testRoot).warnings).not.toContainEqual(
      expect.stringContaining('no "id" set'),
    );
    expect(validateCourse(testRoot, 'web').warnings).toContainEqual(
      expect.stringContaining('no "id" set'),
    );
  });

  it('drops the missing-id warning when --standard overrides web to SCORM', () => {
    createValidProject(testRoot);
    writeConfig(
      testRoot,
      `export default {
  title: "Test",
  language: "en",
  navigation: { mode: "free" },
  completion: { mode: "percentage" },
  scoring: { passingScore: 70 },
  export: { standard: "web" },
};`,
    );
    expect(validateCourse(testRoot).warnings).toContainEqual(
      expect.stringContaining('no "id" set'),
    );
    expect(validateCourse(testRoot, 'scorm12').warnings).not.toContainEqual(
      expect.stringContaining('no "id" set'),
    );
  });

  it('warns on unknown config fields', () => {
    createValidProject(testRoot);
    writeConfig(
      testRoot,
      `export default {
  title: "Test",
  navigation: { mode: "free" },
  completion: { mode: "percentage" },
  scoring: { passingScore: 70 },
  export: { standard: "web" },
  unknownField: true,
};`,
    );
    const { warnings } = validateCourse(testRoot);
    expect(warnings).toContainEqual(
      expect.stringContaining('unknown field "unknownField"'),
    );
  });

  it('errors on invalid navigation.mode', () => {
    createValidProject(testRoot);
    writeConfig(
      testRoot,
      `export default {
  title: "Test",
  navigation: { mode: "chaos" },
  completion: { mode: "percentage" },
  scoring: { passingScore: 70 },
  export: { standard: "web" },
};`,
    );
    const { errors } = validateCourse(testRoot);
    expect(errors).toContainEqual(
      expect.stringContaining(
        '"navigation.mode" must be "free" or "sequential", got "chaos"',
      ),
    );
  });

  it.each([
    ['export', '"scorm12"', 'string'],
    ['navigation', '"free"', 'string'],
    ['completion', '["quiz"]', 'array'],
    ['scoring', '70', 'number'],
  ])('errors when %s is not an object', (key, value, type) => {
    createValidProject(testRoot);
    writeConfig(
      testRoot,
      `export default { title: "Test", language: "en", ${key}: ${value} };`,
    );
    const { errors } = validateCourse(testRoot);
    expect(errors).toContain(
      `course.config.js: "${key}" must be an object, got ${type}`,
    );
  });

  it('treats null sections as unset', () => {
    createValidProject(testRoot);
    writeConfig(
      testRoot,
      `export default { title: "Test", id: "x", language: "en", navigation: null, completion: null, scoring: null, export: null };`,
    );
    expect(validateCourse(testRoot).errors).toEqual([]);
  });

  it('skips web-only checks when export is not an object', () => {
    createValidProject(testRoot);
    writeConfig(
      testRoot,
      `export default { title: "Test", language: "en", export: "scorm12" };`,
    );
    const { errors, warnings } = validateCourse(testRoot);
    expect([...errors, ...warnings]).not.toContainEqual(
      expect.stringContaining('web'),
    );
  });

  it('names the static-literal rule for a function default export', () => {
    createValidProject(testRoot);
    writeConfig(testRoot, `export default () => ({ title: "Test" });`);
    const { errors } = validateCourse(testRoot);
    expect(errors).toContain(
      'course.config.js: the default export must be a static object literal (no variables, function calls, template literals, or computed values)',
    );
  });

  it('judges a non-data read by its own source, not the file on disk', () => {
    writeConfig(testRoot, `export default { title: someTitle };`);
    const read = readCourseConfig(testRoot);
    createValidProject(testRoot);
    const { errors } = validateCourse(testRoot, undefined, read);
    expect(errors).toContain(
      'course.config.js: the default export must be a static object literal (no variables, function calls, template literals, or computed values)',
    );
  });

  it('errors on invalid completion.mode', () => {
    createValidProject(testRoot);
    writeConfig(
      testRoot,
      `export default {
  title: "Test",
  navigation: { mode: "free" },
  completion: { mode: "everything" },
  scoring: { passingScore: 70 },
  export: { standard: "web" },
};`,
    );
    const { errors } = validateCourse(testRoot);
    expect(errors).toContainEqual(
      expect.stringContaining(
        '"completion.mode" must be "quiz", "percentage", or "manual", got "everything"',
      ),
    );
  });

  it('errors on invalid export.standard', () => {
    createValidProject(testRoot);
    writeConfig(
      testRoot,
      `export default {
  title: "Test",
  navigation: { mode: "free" },
  completion: { mode: "percentage" },
  scoring: { passingScore: 70 },
  export: { standard: "tin-can" },
};`,
    );
    const { errors } = validateCourse(testRoot);
    expect(errors).toContainEqual(
      expect.stringContaining(
        '"export.standard" must be "web", "scorm12", "scorm2004", "cmi5", or "xapi", got "tin-can"',
      ),
    );
  });

  it('accepts export.standard "xapi"', () => {
    createValidProject(testRoot);
    writeConfig(
      testRoot,
      `export default {
  title: "Test",
  navigation: { mode: "free" },
  completion: { mode: "percentage" },
  scoring: { passingScore: 70 },
  export: { standard: "xapi" },
};`,
    );
    const { errors } = validateCourse(testRoot);
    expect(errors.filter((e) => e.includes('export.standard'))).toHaveLength(0);
  });

  it('accepts a well-formed export.csp on web export', () => {
    createValidProject(testRoot);
    writeConfig(
      testRoot,
      `export default {
  title: "Test",
  navigation: { mode: "free" },
  completion: { mode: "percentage" },
  scoring: { passingScore: 70 },
  export: { standard: "web", csp: { "font-src": ["https://fonts.gstatic.com"] } },
};`,
    );
    const { errors, warnings } = validateCourse(testRoot);
    expect(errors.filter((e) => e.includes('export.csp'))).toHaveLength(0);
    expect(warnings.filter((w) => w.includes('export.csp'))).toHaveLength(0);
  });

  it('warns on a malformed export.csp', () => {
    createValidProject(testRoot);
    writeConfig(
      testRoot,
      `export default {
  title: "Test",
  navigation: { mode: "free" },
  completion: { mode: "percentage" },
  scoring: { passingScore: 70 },
  export: { standard: "web", csp: { "font-src": "https://x" } },
};`,
    );
    const { warnings } = validateCourse(testRoot);
    expect(warnings).toContainEqual(
      expect.stringContaining(
        '"export.csp" must be false or an object of directive',
      ),
    );
  });

  it('warns that export.csp is ignored on non-web export', () => {
    createValidProject(testRoot);
    writeConfig(
      testRoot,
      `export default {
  title: "Test",
  navigation: { mode: "free" },
  completion: { mode: "percentage" },
  scoring: { passingScore: 70 },
  export: { standard: "scorm12", csp: { "font-src": ["https://x"] } },
};`,
    );
    const { warnings } = validateCourse(testRoot);
    expect(warnings).toContainEqual(
      expect.stringContaining('"export.csp" is ignored when "export.standard"'),
    );
  });

  it('errors on passingScore out of range (too high)', () => {
    createValidProject(testRoot);
    writeConfig(
      testRoot,
      `export default {
  title: "Test",
  navigation: { mode: "free" },
  completion: { mode: "percentage" },
  scoring: { passingScore: 150 },
  export: { standard: "web" },
};`,
    );
    const { errors } = validateCourse(testRoot);
    expect(errors).toContainEqual(
      expect.stringContaining('"scoring.passingScore" must be 0–100, got 150'),
    );
  });

  it('errors on passingScore out of range (negative)', () => {
    createValidProject(testRoot);
    writeConfig(
      testRoot,
      `export default {
  title: "Test",
  navigation: { mode: "free" },
  completion: { mode: "percentage" },
  scoring: { passingScore: -10 },
  export: { standard: "web" },
};`,
    );
    const { errors } = validateCourse(testRoot);
    expect(errors).toContainEqual(
      expect.stringContaining('"scoring.passingScore" must be 0–100, got -10'),
    );
  });

  it('errors on percentageThreshold out of range', () => {
    createValidProject(testRoot);
    writeConfig(
      testRoot,
      `export default {
  title: "Test",
  navigation: { mode: "free" },
  completion: { mode: "percentage", percentageThreshold: 200 },
  scoring: { passingScore: 70 },
  export: { standard: "web" },
};`,
    );
    const { errors } = validateCourse(testRoot);
    expect(errors).toContainEqual(
      expect.stringContaining(
        '"completion.percentageThreshold" must be 0–100, got 200',
      ),
    );
  });

  it('quotes a string passingScore', () => {
    createValidProject(testRoot);
    writeConfig(
      testRoot,
      `export default {
  title: "Test",
  navigation: { mode: "free" },
  completion: { mode: "percentage" },
  scoring: { passingScore: "70" },
  export: { standard: "web" },
};`,
    );
    const { errors } = validateCourse(testRoot);
    expect(errors).toContainEqual(
      expect.stringContaining('"scoring.passingScore" must be 0–100, got "70"'),
    );
  });

  it('errors on NaN passingScore and percentageThreshold', () => {
    createValidProject(testRoot);
    writeConfig(
      testRoot,
      `export default {
  title: "Test",
  navigation: { mode: "free" },
  completion: { mode: "percentage", percentageThreshold: NaN },
  scoring: { passingScore: NaN },
  export: { standard: "web" },
};`,
    );
    const { errors } = validateCourse(testRoot);
    expect(errors).toContainEqual(
      expect.stringContaining('"scoring.passingScore" must be 0–100, got NaN'),
    );
    expect(errors).toContainEqual(
      expect.stringContaining(
        '"completion.percentageThreshold" must be 0–100, got NaN',
      ),
    );
  });

  it.each([
    ['missing', '', 'missing required "title" field'],
    ['only whitespace', 'title: "   ",', '"title" is empty'],
  ])('errors when title is %s', (_, title, message) => {
    createValidProject(testRoot);
    writeConfig(
      testRoot,
      `export default { ${title} language: "en", export: { standard: "web" } };`,
    );
    const { errors } = validateCourse(testRoot);
    expect(errors).toContain(`course.config.js: ${message}`);
  });

  it('errors when title is not a string', () => {
    createValidProject(testRoot);
    writeConfig(
      testRoot,
      `export default {
  title: 123,
  navigation: { mode: "free" },
  completion: { mode: "percentage" },
  scoring: { passingScore: 70 },
  export: { standard: "web" },
};`,
    );
    const { errors } = validateCourse(testRoot);
    expect(errors).toContainEqual(
      expect.stringContaining('"title" must be a string, got number'),
    );
  });

  it('names null, not object, when title is null', () => {
    createValidProject(testRoot);
    writeConfig(
      testRoot,
      `export default {
  title: null,
  navigation: { mode: "free" },
  completion: { mode: "percentage" },
  scoring: { passingScore: 70 },
  export: { standard: "web" },
};`,
    );
    const { errors } = validateCourse(testRoot);
    expect(errors).toContainEqual(
      expect.stringContaining('"title" must be a string, got null'),
    );
  });

  describe('version', () => {
    const versionErrors = (version: string, standard = 'scorm12') => {
      createValidProject(testRoot);
      writeConfig(
        testRoot,
        `export default { title: "Test", language: "en", ${version} export: { standard: "${standard}" } };`,
      );
      return validateCourse(testRoot).errors.filter((e) =>
        e.includes('"version"'),
      );
    };

    it.each([
      '"12/25/2026"',
      '"1.0\\\\2"',
      '"1:0"',
      '"v2"',
      '"1.0 beta"',
      '"1.0\\n"',
      '" "',
      '2',
      '0',
      'null',
    ])('errors when it is %s', (version) => {
      expect(versionErrors(`version: ${version},`)).toEqual([
        expect.stringContaining(
          'must be a string that starts with a digit and has only letters, digits, ".", "-", "+" and "_"',
        ),
      ]);
    });

    it.each(STANDARD_IDS)('errors under %s', (standard) => {
      expect(versionErrors('version: "v2",', standard)).toHaveLength(1);
    });

    it.each([
      'version: "1.0.0",',
      'version: "2026-12-25",',
      'version: "1.2.0-beta.1+7",',
      'version: "1_0",',
      'version: "",',
      '',
    ])('accepts a config with {%s}', (version) => {
      expect(versionErrors(version)).toEqual([]);
    });
  });

  it('warns only when a $assets branding.logo is missing from assets/', () => {
    createValidProject(testRoot);
    writeConfig(
      testRoot,
      `export default {
  title: "Test",
  branding: { logo: "$assets/logo.png" },
  navigation: { mode: "free" },
  completion: { mode: "percentage" },
  scoring: { passingScore: 70 },
  export: { standard: "web" },
};`,
    );
    const logoWarning = (warnings: string[]) =>
      warnings.filter(
        (w) =>
          w ===
          'course.config.js: "branding.logo": "$assets/logo.png" not found in assets/ directory',
      );
    expect(logoWarning(validateCourse(testRoot).warnings)).toHaveLength(1);

    writeFile(testRoot, 'assets/logo.png', 'fake-image');
    expect(logoWarning(validateCourse(testRoot).warnings)).toHaveLength(0);
  });

  it('warns on branding fields other than logo', () => {
    createValidProject(testRoot);
    writeConfig(
      testRoot,
      `export default {
  title: "Test",
  branding: { primaryColor: "#3366ff", fontFamily: "Inter, sans-serif" },
  navigation: { mode: "free" },
  completion: { mode: "percentage" },
  scoring: { passingScore: 70 },
  export: { standard: "web" },
};`,
    );
    const { warnings } = validateCourse(testRoot);
    expect(warnings).toContainEqual(
      expect.stringContaining(
        'unknown field "branding.primaryColor" will be ignored',
      ),
    );
    expect(warnings).toContainEqual(
      expect.stringContaining(
        'unknown field "branding.fontFamily" will be ignored',
      ),
    );
  });

  it('warns when branding is an array', () => {
    createValidProject(testRoot);
    writeConfig(
      testRoot,
      `export default {
  title: "Test",
  branding: ["#fff"],
  navigation: { mode: "free" },
  completion: { mode: "percentage" },
  scoring: { passingScore: 70 },
  export: { standard: "web" },
};`,
    );
    const { warnings } = validateCourse(testRoot);
    expect(warnings).toContainEqual(
      expect.stringContaining('"branding" must be an object, got array'),
    );
  });

  it('errors on unparseable config', () => {
    writeFile(testRoot, 'course.config.js', 'this is not valid JS;');
    mkdirp(testRoot, 'pages', '01-s', '01-l');
    writeFile(
      testRoot,
      'pages/01-s/_meta.js',
      'export default { title: "S" };',
    );
    writeFile(
      testRoot,
      'pages/01-s/01-l/_meta.js',
      'export default { title: "L" };',
    );
    writeFile(testRoot, 'pages/01-s/01-l/p.svelte', '<p>Hi</p>');

    const { errors } = validateCourse(testRoot);
    expect(errors).toContainEqual(expect.stringContaining('could not parse'));
  });
});

// ---- _meta.js Validation ----

describe('_meta.js validation', () => {
  it('errors on _meta.js with valid export followed by junk', () => {
    createValidProject(testRoot);
    writeFile(
      testRoot,
      'pages/01-section/_meta.js',
      `export default { title: "S" };\nconst broken =`,
    );
    const { errors } = validateCourse(testRoot);
    expect(errors).toContainEqual(
      expect.stringContaining('_meta.js: could not parse'),
    );
  });

  it('errors on a _meta.js with no default export', () => {
    createValidProject(testRoot);
    writeFile(
      testRoot,
      'pages/01-section/_meta.js',
      'export const title = "S";',
    );
    const { errors } = validateCourse(testRoot);
    expect(errors).toContain(
      'pages/01-section/_meta.js: must use `export default { ... }` syntax',
    );
  });

  it('errors on a _meta.js default export that is not data', () => {
    createValidProject(testRoot);
    writeFile(
      testRoot,
      'pages/01-section/_meta.js',
      'export default { title: sectionTitle };',
    );
    const { errors } = validateCourse(testRoot);
    expect(errors).toContain(
      'pages/01-section/_meta.js: the default export must be a static object literal (no variables, function calls, template literals, or computed values)',
    );
  });

  it('errors on _meta.js missing title', () => {
    createValidProject(testRoot);
    writeFile(
      testRoot,
      'pages/01-section/_meta.js',
      'export default { pages: ["page"] };',
    );
    const { errors } = validateCourse(testRoot);
    expect(errors).toContainEqual(
      expect.stringContaining('_meta.js: missing required "title" field'),
    );
  });

  it.each(['pages/01-section/_meta.js', 'pages/01-section/01-lesson/_meta.js'])(
    'errors when %s is missing',
    (meta) => {
      createValidProject(testRoot);
      rmSync(resolve(testRoot, meta));
      const { errors } = validateCourse(testRoot);
      expect(errors).toContain(
        `${meta}: missing. Every section and lesson folder with pages needs a _meta.js with a "title".`,
      );
    },
  );

  it('allows a section with no pages and no _meta.js', () => {
    createValidProject(testRoot);
    mkdirSync(resolve(testRoot, 'pages/02-empty/01-draft'), {
      recursive: true,
    });
    expect(validateCourse(testRoot).errors).toEqual([]);
  });

  it('ignores the _meta.js of a folder with no pages', () => {
    createValidProject(testRoot);
    writeFile(
      testRoot,
      'pages/01-section/02-draft/_meta.js',
      'export default { title: 5 };',
    );
    expect(validateCourse(testRoot).errors).toEqual([]);
  });

  it('errors when pages array references missing file', () => {
    createValidProject(testRoot);
    writeFile(
      testRoot,
      'pages/01-section/01-lesson/_meta.js',
      'export default { title: "Lesson", pages: ["page", "missing-page"] };',
    );
    const { errors } = validateCourse(testRoot);
    expect(errors).toContainEqual(
      expect.stringContaining(
        'pages array lists "missing-page" but missing-page.svelte not found',
      ),
    );
  });

  it('warns for each repeated entry in the pages array', () => {
    createValidProject(testRoot);
    writeFile(
      testRoot,
      'pages/01-section/01-lesson/_meta.js',
      'export default { title: "Lesson", pages: ["page", "page.svelte", "page"] };',
    );
    const { errors, warnings } = validateCourse(testRoot);
    expect(errors).toEqual([]);
    expect(warnings).toContain(
      'pages/01-section/01-lesson/_meta.js: pages array lists the same page as "page" and "page.svelte", so only the first entry counts',
    );
    expect(warnings).toContain(
      'pages/01-section/01-lesson/_meta.js: pages array lists "page" more than once, so only the first entry counts',
    );
  });

  it('errors on a non-string _meta.js title', () => {
    createValidProject(testRoot);
    writeFile(
      testRoot,
      'pages/01-section/_meta.js',
      'export default { title: { en: "Intro" } };',
    );
    const { errors } = validateCourse(testRoot);
    expect(errors).toContainEqual(
      'pages/01-section/_meta.js: "title" must be a string, got object',
    );
  });

  it('treats a null pages value as no pages list', () => {
    createValidProject(testRoot);
    writeFile(
      testRoot,
      'pages/01-section/01-lesson/_meta.js',
      'export default { title: "Lesson", pages: null };',
    );
    const { errors } = validateCourse(testRoot);
    expect(errors).toEqual([]);
  });

  it('errors on a pages value that is not an array of strings', () => {
    createValidProject(testRoot);
    writeFile(
      testRoot,
      'pages/01-section/01-lesson/_meta.js',
      'export default { title: "Lesson", pages: "page" };',
    );
    const { errors } = validateCourse(testRoot);
    expect(errors).toContainEqual(
      'pages/01-section/01-lesson/_meta.js: "pages" must be an array of page file names, got "page"',
    );
  });
});

// ---- pageConfig Validation ----

describe('pageConfig validation', () => {
  it.each([
    ['has no pageConfig', '<h1>Hi</h1>', 'missing required pageConfig.title'],
    [
      'has no pageConfig.title',
      '<script module>export const pageConfig = { required: false };</script>',
      'missing required pageConfig.title',
    ],
    [
      'has an empty pageConfig.title',
      '<script module>export const pageConfig = { title: " " };</script>',
      'pageConfig.title is empty',
    ],
  ])('errors when a page %s', (_, source, message) => {
    createValidProject(testRoot);
    writeFile(testRoot, 'pages/01-section/01-lesson/page.svelte', source);
    const { errors } = validateCourse(testRoot);
    expect(errors).toContainEqual(
      expect.stringContaining(
        `pages/01-section/01-lesson/page.svelte: ${message}`,
      ),
    );
  });

  it('errors on a context="module" script', () => {
    createValidProject(testRoot);
    writeFile(
      testRoot,
      'pages/01-section/01-lesson/page.svelte',
      `<script context="module">
export const pageConfig = { title: "Hello" };
</script>
<h1>Hello</h1>`,
    );
    const { errors } = validateCourse(testRoot);
    expect(errors).toContainEqual(
      expect.stringContaining('<script context="module"> is not supported'),
    );
  });

  it.each([
    [
      'a string literal',
      `<script>const snippet = '<script context="module">';</script>`,
    ],
    ['a markup expression', `<pre>{'<script context="module">'}</pre>`],
    [
      'a data-context attribute',
      `<script data-context="module">let a = 1;</script>`,
    ],
  ])('accepts context="module" text in %s', (_label, extra) => {
    createValidProject(testRoot);
    writeFile(
      testRoot,
      'pages/01-section/01-lesson/page.svelte',
      `<script module>
export const pageConfig = { title: "Hello" };
</script>
${extra}
<h1>Hello</h1>`,
    );
    const { errors } = validateCourse(testRoot);
    expect(errors.filter((e) => e.includes('context="module"'))).toHaveLength(
      0,
    );
  });

  it('errors on non-static pageConfig (function call)', () => {
    createValidProject(testRoot);
    writeFile(
      testRoot,
      'pages/01-section/01-lesson/page.svelte',
      `<script module>
export const pageConfig = getConfig();
</script>
<h1>Hello</h1>`,
    );
    const { errors } = validateCourse(testRoot);
    expect(errors).toContainEqual(
      expect.stringContaining('pageConfig must be a static object literal'),
    );
  });

  it('errors on non-static pageConfig (variable reference)', () => {
    createValidProject(testRoot);
    writeFile(
      testRoot,
      'pages/01-section/01-lesson/page.svelte',
      `<script module>
const cfg = { title: "Hello" };
export const pageConfig = cfg;
</script>
<h1>Hello</h1>`,
    );
    const { errors } = validateCourse(testRoot);
    expect(errors).toContainEqual(
      expect.stringContaining('pageConfig must be a static object literal'),
    );
  });

  it('errors on pageConfig with invalid JSON5', () => {
    createValidProject(testRoot);
    writeFile(
      testRoot,
      'pages/01-section/01-lesson/page.svelte',
      `<script module>
export const pageConfig = { title: "ok", quiz: { graded: function() {} } };
</script>
<h1>Hello</h1>`,
    );
    const { errors } = validateCourse(testRoot);
    expect(errors).toContainEqual(
      expect.stringContaining('pageConfig must be a static object literal'),
    );
  });

  it('names Infinity, not null, for an infinite pageConfig.weight', () => {
    createValidProject(testRoot);
    writeFile(
      testRoot,
      'pages/01-section/01-lesson/page.svelte',
      `<script module>
export const pageConfig = { title: "Quiz", weight: Infinity, quiz: { graded: true } };
</script>
<h1>Quiz</h1>`,
    );
    const { warnings } = validateCourse(testRoot);
    expect(warnings).toContainEqual(
      expect.stringContaining(
        'pageConfig.weight Infinity is not a positive finite number',
      ),
    );
  });

  it('warns on a non-positive pageConfig.weight', () => {
    createValidProject(testRoot);
    writeFile(
      testRoot,
      'pages/01-section/01-lesson/page.svelte',
      `<script module>
export const pageConfig = { title: "Quiz", weight: 0, quiz: { graded: true } };
</script>
<h1>Quiz</h1>`,
    );
    const { warnings } = validateCourse(testRoot);
    expect(warnings).toContainEqual(
      expect.stringContaining(
        'pageConfig.weight 0 is not a positive finite number',
      ),
    );
  });

  it('errors on a non-boolean pageConfig.graded', () => {
    createValidProject(testRoot);
    writeFile(
      testRoot,
      'pages/01-section/01-lesson/page.svelte',
      `<script module>
export const pageConfig = { title: "Exam", graded: "yes" };
</script>
<h1>Exam</h1>`,
    );
    const { errors } = validateCourse(testRoot);
    expect(errors).toContainEqual(
      expect.stringContaining('pageConfig.graded must be a boolean'),
    );
  });

  it('errors on a non-boolean pageConfig.required', () => {
    createValidProject(testRoot);
    writeGradedPage(testRoot, 'page', 'required: "no"');
    const { errors } = validateCourse(testRoot);
    expect(errors).toContainEqual(
      expect.stringContaining('pageConfig.required must be a boolean'),
    );
  });

  it.each([
    ['required', 'false'],
    ['weight', '40'],
  ])(
    'warns when %s is set on a page that is not declared graded',
    (field, value) => {
      createValidProject(testRoot);
      writeFile(
        testRoot,
        'pages/01-section/01-lesson/page.svelte',
        `<script module>
export const pageConfig = { title: "Just Prose", ${field}: ${value} };
</script>
<h1>Just prose</h1>`,
      );
      const { warnings } = validateCourse(testRoot);
      expect(warnings).toContainEqual(
        expect.stringContaining(
          `pageConfig.${field} only applies to a graded page`,
        ),
      );
    },
  );

  it('warns on pageConfig fields it ignores', () => {
    createValidProject(testRoot);
    writeGradedPage(testRoot, 'practice', 'requried: false');
    const { warnings } = validateCourse(testRoot);
    expect(warnings).toContainEqual(
      expect.stringContaining('unknown field pageConfig.requried is ignored'),
    );
  });

  it('warns when graded questions sit in different branches of one {#if}', () => {
    createValidProject(testRoot);
    writeGradedPage(
      testRoot,
      'branch',
      '',
      `{#if pathA}
  <MultipleChoice graded id="qa" question="A?" options={['x', 'y']} correct={0} />
{:else if pathB}
  <MultipleChoice graded id="qb" question="B?" options={['x', 'y']} correct={0} />
{/if}`,
    );
    writeGradedPage(
      testRoot,
      'reveal',
      '',
      `<MultipleChoice graded id="q1" question="A?" options={['x', 'y']} correct={0} />
{#if shown}
  <MultipleChoice graded id="q2" question="B?" options={['x', 'y']} correct={0} />
{:else}
  <MultipleChoice id="practice" question="C?" options={['x', 'y']} correct={0} />
{/if}`,
    );
    writeGradedPage(
      testRoot,
      'fallback',
      '',
      `{#each items as item}
  <MultipleChoice graded id="qa" question="A?" options={['x', 'y']} correct={0} />
{:else}
  <MultipleChoice graded id="qb" question="B?" options={['x', 'y']} correct={0} />
{/each}`,
    );
    writeGradedPage(
      testRoot,
      'loaded',
      '',
      `{#await load() then data}
  <MultipleChoice graded id="qa" question="A?" options={['x', 'y']} correct={0} />
{:catch error}
  <MultipleChoice graded id="qb" question="B?" options={['x', 'y']} correct={0} />
{/await}`,
    );
    const branchWarnings = validateCourse(testRoot).warnings.filter((w) =>
      w.includes('different branches of one {#if}, {#each} or {#await}'),
    );
    expect(branchWarnings).toEqual([
      expect.stringContaining('branch.svelte'),
      expect.stringContaining('fallback.svelte'),
      expect.stringContaining('loaded.svelte'),
    ]);
  });

  it('warns on quiz fields it ignores, pointing page-level ones to pageConfig', () => {
    createValidProject(testRoot);
    writeFile(
      testRoot,
      'pages/01-section/01-lesson/page.svelte',
      `<script module>
export const pageConfig = { title: "Practice", quiz: { graded: true, required: false, weight: 50, attempts: 2 } };
</script>
<h1>Practice</h1>`,
    );
    const { warnings } = validateCourse(testRoot);
    expect(warnings).toEqual(
      expect.arrayContaining([
        expect.stringContaining(
          'quiz.required is ignored. Set required on pageConfig',
        ),
        expect.stringContaining(
          'quiz.weight is ignored. Set weight on pageConfig',
        ),
        expect.stringContaining('unknown field quiz.attempts'),
      ]),
    );
  });

  it('warns when every graded page is optional under a quiz verdict', () => {
    createValidProject(testRoot);
    writeGradedPage(testRoot, 'page', 'required: false');
    const { warnings } = validateCourse(testRoot);
    expect(warnings).toContainEqual(
      expect.stringContaining('every graded page sets required: false'),
    );
  });

  it('stays quiet when one graded page is required', () => {
    createValidProject(testRoot);
    writeGradedPage(testRoot, 'page', 'required: false');
    writeGradedPage(testRoot, 'exam');
    const { warnings } = validateCourse(testRoot);
    expect(
      warnings.filter((w) => w.includes('every graded page sets required')),
    ).toEqual([]);
  });

  it('warns on the weight total behind a single required page', () => {
    createValidProject(testRoot);
    writeGradedPage(testRoot, 'exam', 'weight: 40');
    writeGradedPage(testRoot, 'p1', 'required: false, weight: 30');
    writeGradedPage(testRoot, 'p2', 'required: false, weight: 30');
    const { warnings } = validateCourse(testRoot);
    const sum = warnings.filter((w) => w.includes('weights sum to'));
    expect(sum).toHaveLength(1);
    expect(sum[0]).toContain('sum to 40, not 100');
    expect(sum[0]).toContain('leaves out the optional pages');
  });

  it('reads the weight scale off the required pages alone', () => {
    createValidProject(testRoot);
    writeGradedPage(testRoot, 'a', 'weight: 2');
    writeGradedPage(testRoot, 'b', 'weight: 3');
    writeGradedPage(testRoot, 'practice', 'required: false, weight: 10');
    const { warnings } = validateCourse(testRoot);
    expect(warnings.filter((w) => w.includes('weights sum to'))).toEqual([]);
  });

  it('does not quote a total when no graded page is required', () => {
    createValidProject(testRoot);
    writeGradedPage(testRoot, 'a', 'required: false, weight: 25');
    writeGradedPage(testRoot, 'b', 'required: false, weight: 75');
    const { infos, warnings } = validateCourse(testRoot);
    const weighting = infos!.filter((i) => i.includes('score weighting'));
    expect(weighting).toHaveLength(1);
    expect(weighting[0]).toContain('no graded page is required');
    expect(weighting[0]).not.toContain('%');
    expect(warnings.filter((w) => w.includes('weights sum to'))).toEqual([]);
  });

  it('quotes each weight share against the required pages alone', () => {
    createValidProject(testRoot);
    writeGradedPage(testRoot, 'page', 'weight: 25');
    writeGradedPage(testRoot, 'exam', 'weight: 75');
    writeGradedPage(testRoot, 'practice', 'required: false, weight: 100');
    const { infos } = validateCourse(testRoot);
    expect(infos).toContainEqual(expect.stringContaining('page.svelte 25.0%'));
    expect(infos).toContainEqual(expect.stringContaining('exam.svelte 75.0%'));
    expect(infos).toContainEqual(
      expect.stringContaining('practice.svelte weight 100'),
    );
  });

  it('errors when quiz completion has no required graded page to judge', () => {
    createValidProject(testRoot);
    writeConfig(
      testRoot,
      `export default {
  title: "Test",
  navigation: { mode: "free" },
  completion: { mode: "quiz" },
  scoring: { passingScore: 70 },
  export: { standard: "web" },
};`,
    );
    writeGradedPage(testRoot, 'page', 'required: false');
    const { errors } = validateCourse(testRoot);
    expect(errors).toContainEqual(
      expect.stringContaining('the course can never complete'),
    );
  });

  it('warns about a graded page with no weight beside pages that declare one', () => {
    createValidProject(testRoot);
    writeFile(
      testRoot,
      'pages/01-section/01-lesson/page.svelte',
      `<script module>
export const pageConfig = { title: "Check", graded: true, weight: 100 };
</script>
<h1>Check</h1>`,
    );
    writeFile(
      testRoot,
      'pages/01-section/01-lesson/exam.svelte',
      `<script module>
export const pageConfig = { title: "Exam", graded: true };
</script>
<h1>Exam</h1>`,
    );
    const { warnings } = validateCourse(testRoot);
    expect(warnings).toContainEqual(
      expect.stringContaining('graded without a pageConfig.weight'),
    );
    expect(warnings).toContainEqual(expect.stringContaining('exam.svelte'));
  });

  it('reports the effective weighting as a note, not a warning', () => {
    createValidProject(testRoot);
    writeFile(
      testRoot,
      'pages/01-section/01-lesson/page.svelte',
      `<script module>
export const pageConfig = { title: "Check", graded: true, weight: 25 };
</script>
<h1>Check</h1>`,
    );
    writeFile(
      testRoot,
      'pages/01-section/01-lesson/exam.svelte',
      `<script module>
export const pageConfig = { title: "Exam", graded: true, weight: 75 };
</script>
<h1>Exam</h1>`,
    );
    const { warnings, infos } = validateCourse(testRoot);
    expect(infos).toContainEqual(expect.stringContaining('25.0%'));
    expect(infos).toContainEqual(expect.stringContaining('75.0%'));
    expect(warnings.filter((w) => w.includes('weight'))).toEqual([]);
  });

  it('warns when fractional weights fall short of 1', () => {
    createValidProject(testRoot);
    writeFile(
      testRoot,
      'pages/01-section/01-lesson/page.svelte',
      `<script module>
export const pageConfig = { title: "Check", graded: true, weight: 0.25 };
</script>
<h1>Check</h1>`,
    );
    writeFile(
      testRoot,
      'pages/01-section/01-lesson/exam.svelte',
      `<script module>
export const pageConfig = { title: "Exam", graded: true, weight: 0.5 };
</script>
<h1>Exam</h1>`,
    );
    const { warnings, infos } = validateCourse(testRoot);
    expect(infos).toContainEqual(expect.stringContaining('33.3%'));
    expect(warnings).toContainEqual(
      expect.stringContaining('weights sum to 0.75, not 1'),
    );
  });

  it('stays quiet for bare ratio weights', () => {
    createValidProject(testRoot);
    writeFile(
      testRoot,
      'pages/01-section/01-lesson/page.svelte',
      `<script module>
export const pageConfig = { title: "Check", graded: true, weight: 2 };
</script>
<h1>Check</h1>`,
    );
    writeFile(
      testRoot,
      'pages/01-section/01-lesson/exam.svelte',
      `<script module>
export const pageConfig = { title: "Exam", graded: true, weight: 3 };
</script>
<h1>Exam</h1>`,
    );
    const { warnings } = validateCourse(testRoot);
    expect(warnings.filter((w) => w.includes('weights sum to'))).toEqual([]);
  });

  it('stays quiet for a single graded page with a lone weight', () => {
    createValidProject(testRoot);
    writeFile(
      testRoot,
      'pages/01-section/01-lesson/page.svelte',
      `<script module>
export const pageConfig = { title: "Exam", graded: true, weight: 10 };
</script>
<h1>Exam</h1>`,
    );
    const { warnings } = validateCourse(testRoot);
    expect(warnings.filter((w) => w.includes('weights sum to'))).toEqual([]);
  });

  it('stays quiet for weights that mix fractions and whole ratios', () => {
    createValidProject(testRoot);
    writeFile(
      testRoot,
      'pages/01-section/01-lesson/page.svelte',
      `<script module>
export const pageConfig = { title: "Check", graded: true, weight: 0.5 };
</script>
<h1>Check</h1>`,
    );
    writeFile(
      testRoot,
      'pages/01-section/01-lesson/exam.svelte',
      `<script module>
export const pageConfig = { title: "Exam", graded: true, weight: 3 };
</script>
<h1>Exam</h1>`,
    );
    const { warnings } = validateCourse(testRoot);
    expect(warnings.filter((w) => w.includes('weights sum to'))).toEqual([]);
  });

  it('warns when percentage-style weights fall well short of 100', () => {
    createValidProject(testRoot);
    for (const name of ['page', 'exam'] as const) {
      writeFile(
        testRoot,
        `pages/01-section/01-lesson/${name}.svelte`,
        `<script module>
export const pageConfig = { title: "${name}", graded: true, weight: 25 };
</script>
<h1>${name}</h1>`,
      );
    }
    const { warnings } = validateCourse(testRoot);
    expect(warnings).toContainEqual(
      expect.stringContaining('weights sum to 50, not 100'),
    );
  });

  it('warns on percentage-style weights with a dropped digit', () => {
    createValidProject(testRoot);
    for (const [name, weight] of [
      ['page', 40],
      ['exam', 4],
      ['final', 50],
    ] as const) {
      writeFile(
        testRoot,
        `pages/01-section/01-lesson/${name}.svelte`,
        `<script module>
export const pageConfig = { title: "${name}", graded: true, weight: ${weight} };
</script>
<h1>${name}</h1>`,
      );
    }
    const { warnings } = validateCourse(testRoot);
    expect(warnings).toContainEqual(
      expect.stringContaining('weights sum to 94, not 100'),
    );
  });

  it('warns when a percentage-style set is skewed by an undeclared graded page', () => {
    createValidProject(testRoot);
    writeFile(
      testRoot,
      'pages/01-section/01-lesson/page.svelte',
      `<script module>
export const pageConfig = { title: "Check", graded: true, weight: 30 };
</script>
<h1>Check</h1>`,
    );
    writeFile(
      testRoot,
      'pages/01-section/01-lesson/exam.svelte',
      `<script module>
export const pageConfig = { title: "Exam", graded: true, weight: 70 };
</script>
<h1>Exam</h1>`,
    );
    writeFile(
      testRoot,
      'pages/01-section/01-lesson/extra.svelte',
      `<script module>
export const pageConfig = { title: "Extra", graded: true };
</script>
<h1>Extra</h1>`,
    );
    const { warnings } = validateCourse(testRoot);
    expect(warnings).toContainEqual(
      expect.stringContaining('weights sum to 101, not 100'),
    );
  });

  it('errors on quiz.maxAttempts invalid value', () => {
    createValidProject(testRoot);
    writeFile(
      testRoot,
      'pages/01-section/01-lesson/page.svelte',
      `<script module>
export const pageConfig = { title: "Quiz", quiz: { maxAttempts: -1, graded: true } };
</script>
<h1>Quiz</h1>`,
    );
    const { errors } = validateCourse(testRoot);
    expect(errors).toContainEqual(
      expect.stringContaining(
        'quiz.maxAttempts must be a positive number or Infinity, got -1',
      ),
    );
  });

  it.each([
    ['true', 'boolean'],
    ['0', 'number'],
    ['""', 'string'],
    ['["graded"]', 'array'],
  ])('errors on a non-object quiz: %s', (quiz, type) => {
    createValidProject(testRoot);
    writeFile(
      testRoot,
      'pages/01-section/01-lesson/page.svelte',
      `<script module>
export const pageConfig = { title: "Quiz", quiz: ${quiz} };
</script>
<h1>Quiz</h1>`,
    );
    const { errors, warnings } = validateCourse(testRoot);
    expect(errors).toContain(
      `pages/01-section/01-lesson/page.svelte: pageConfig.quiz must be an object, got ${type}`,
    );
    expect(warnings.some((w) => w.includes('quiz page'))).toBe(false);
  });

  it('quotes a string quiz.maxAttempts', () => {
    createValidProject(testRoot);
    writeFile(
      testRoot,
      'pages/01-section/01-lesson/page.svelte',
      `<script module>
export const pageConfig = { title: "Quiz", quiz: { maxAttempts: "3" } };
</script>
<h1>Quiz</h1>`,
    );
    const { errors } = validateCourse(testRoot);
    expect(errors).toContainEqual(
      expect.stringContaining(
        'quiz.maxAttempts must be a positive number or Infinity, got "3"',
      ),
    );
  });

  it('errors on quiz.maxAttempts zero', () => {
    createValidProject(testRoot);
    writeFile(
      testRoot,
      'pages/01-section/01-lesson/page.svelte',
      `<script module>
export const pageConfig = { title: "Quiz", quiz: { maxAttempts: 0 } };
</script>
<h1>Quiz</h1>`,
    );
    const { errors } = validateCourse(testRoot);
    expect(errors).toContainEqual(
      expect.stringContaining(
        'quiz.maxAttempts must be a positive number or Infinity, got 0',
      ),
    );
  });

  it('accepts quiz.maxAttempts Infinity', () => {
    createValidProject(testRoot);
    writeFile(
      testRoot,
      'pages/01-section/01-lesson/page.svelte',
      `<script module>
export const pageConfig = { title: "Quiz", quiz: { maxAttempts: Infinity, graded: true } };
</script>
<h1>Quiz</h1>`,
    );
    const { errors } = validateCourse(testRoot);
    expect(errors.filter((e) => e.includes('maxAttempts'))).toHaveLength(0);
  });

  it('errors on quiz.graded not boolean', () => {
    createValidProject(testRoot);
    writeFile(
      testRoot,
      'pages/01-section/01-lesson/page.svelte',
      `<script module>
export const pageConfig = { title: "Quiz", quiz: { graded: "yes" } };
</script>
<h1>Quiz</h1>`,
    );
    const { errors } = validateCourse(testRoot);
    expect(errors).toContainEqual(
      expect.stringContaining('quiz.graded must be a boolean, got "yes"'),
    );
  });

  it('errors on quiz.gatesProgress not boolean', () => {
    createValidProject(testRoot);
    writeFile(
      testRoot,
      'pages/01-section/01-lesson/page.svelte',
      `<script module>
export const pageConfig = { title: "Quiz", quiz: { gatesProgress: "yes" } };
</script>
<h1>Quiz</h1>`,
    );
    const { errors } = validateCourse(testRoot);
    expect(errors).toContainEqual(
      expect.stringContaining(
        'quiz.gatesProgress must be a boolean, got "yes"',
      ),
    );
  });

  it('errors on invalid quiz.feedbackMode', () => {
    createValidProject(testRoot);
    writeFile(
      testRoot,
      'pages/01-section/01-lesson/page.svelte',
      `<script module>
export const pageConfig = { title: "Quiz", quiz: { feedbackMode: "imediate" } };
</script>
<h1>Quiz</h1>`,
    );
    const { errors } = validateCourse(testRoot);
    expect(errors).toContainEqual(
      expect.stringContaining(
        'quiz.feedbackMode must be "review", "immediate", or "never", got "imediate"',
      ),
    );
  });

  it('errors on invalid quiz.retryMode', () => {
    createValidProject(testRoot);
    writeFile(
      testRoot,
      'pages/01-section/01-lesson/page.svelte',
      `<script module>
export const pageConfig = { title: "Quiz", quiz: { retryMode: "partial" } };
</script>
<h1>Quiz</h1>`,
    );
    const { errors } = validateCourse(testRoot);
    expect(errors).toContainEqual(
      expect.stringContaining(
        'quiz.retryMode must be "full" or "incorrect-only", got "partial"',
      ),
    );
  });

  describe('quiz bank', () => {
    function bankPage(quiz: string, questions: string, script = '') {
      createValidProject(testRoot);
      writeFile(
        testRoot,
        'pages/01-section/01-lesson/page.svelte',
        `<script module>
export const pageConfig = { title: "Quiz", quiz: ${quiz} };
</script>
<script>
  import { MultipleChoice } from 'tessera-learn';${script}
</script>
<h1>Quiz</h1>
${questions}`,
      );
      return validateCourse(testRoot);
    }

    const mc = (id: string, pool?: string) =>
      `<MultipleChoice id="${id}"${pool ? ` pool="${pool}"` : ''} question="Q?" options={['x', 'y']} correct={0} />`;

    it('accepts draw, pools and shuffle that the page can fill', () => {
      const { errors, warnings } = bankPage(
        '{ graded: true, draw: { basics: 1, advanced: 1 }, shuffle: true }',
        [mc('intro'), mc('b1', 'basics'), mc('a1', 'advanced')].join('\n'),
      );
      expect(errors).toEqual([]);
      expect(warnings.filter((w) => /pool|draw|shuffle/.test(w))).toEqual([]);
    });

    it.each(['0', '1.5', '"3"', '{}', '{ basics: 0 }'])(
      'errors on quiz.draw %s',
      (draw) => {
        const { errors } = bankPage(`{ draw: ${draw} }`, mc('a'));
        expect(errors).toContainEqual(
          expect.stringContaining('quiz.draw must be a positive whole number'),
        );
      },
    );

    it('errors on a non-boolean quiz.shuffle', () => {
      const { errors } = bankPage('{ shuffle: "yes" }', mc('a'));
      expect(errors).toContainEqual(expect.stringContaining('quiz.shuffle'));
    });

    it('errors when a draw count is larger than its pool', () => {
      const { errors } = bankPage(
        '{ draw: { basics: 2 } }',
        mc('b1', 'basics'),
      );
      expect(errors).toContainEqual(
        expect.stringContaining(
          'quiz.draw asks for 2 from pool "basics", but the page has 1',
        ),
      );
      const { errors: whole } = bankPage('{ draw: 3 }', mc('a') + mc('b'));
      expect(whole).toContainEqual(
        expect.stringContaining(
          'quiz.draw asks for 3 questions, but the page has 2',
        ),
      );
    });

    it('reports one error for a bad draw or a bad pool, not a cascade', () => {
      const badDraw = bankPage(
        '{ draw: "3" }',
        mc('a', 'basics') + mc('b', 'basics'),
      );
      expect(badDraw.errors.filter((e) => /quiz\.draw|pool/.test(e))).toEqual([
        expect.stringContaining('quiz.draw must be a positive whole number'),
      ]);

      const badPool = bankPage(
        '{ draw: 2 }',
        mc('a') +
          `<MultipleChoice id="b" pool={1} question="Q?" options={['x', 'y']} correct={0} />`,
      );
      expect(badPool.errors.filter((e) => /quiz\.draw|pool/.test(e))).toEqual([
        expect.stringMatching(/pool must be a string, got number\.$/),
      ]);
    });

    it.each([
      './shared.svelte',
      './shared.mjs',
      '@acme/course-bank',
      '@acme/course.bank',
      'course.bank',
      './Bank.svelte?bank',
    ])(
      'skips the count when a component imported from %s can add questions',
      (from) => {
        const { errors } = bankPage(
          '{ draw: { basics: 2 } }',
          mc('b1', 'basics') + '\n<Shared />',
          `\n  import Shared from '${from}';`,
        );
        expect(errors.filter((e) => e.includes('asks for'))).toEqual([]);
      },
    );

    it.each(['./logo.svg', '@acme/theme/styles.css', './Bank.svelte?raw'])(
      'still counts when the only other import is the asset %s',
      (from) => {
        const { errors } = bankPage(
          '{ draw: { basics: 2 } }',
          mc('b1', 'basics'),
          `\n  import asset from '${from}';`,
        );
        expect(errors).toContainEqual(expect.stringContaining('asks for 2'));
      },
    );

    it.each([
      [
        "import { MultipleChoice as MC } from 'tessera-learn';",
        '<MC id="a" question="Q?" options={[\'x\', \'y\']} correct={0} />',
      ],
      [
        "import * as T from 'tessera-learn';",
        '<T.MultipleChoice id="a" question="Q?" options={[\'x\', \'y\']} correct={0} />',
      ],
      [
        'const MC = MultipleChoice;',
        '<MC id="a" question="Q?" options={[\'x\', \'y\']} correct={0} />',
      ],
      [
        'let Q = $state(MultipleChoice);',
        '<svelte:component this={Q} id="a" question="Q?" options={[\'x\', \'y\']} correct={0} />',
      ],
    ])(
      'skips the count when a question is rendered under another name: %s',
      (imp, q) => {
        const { errors } = bankPage('{ draw: 1 }', q, `\n  ${imp}`);
        expect(errors.filter((e) => e.includes('asks for'))).toEqual([]);
      },
    );

    it('skips the count for a question inside a snippet', () => {
      const { errors } = bankPage(
        '{ draw: 2 }',
        `{#snippet q()}${mc('a')}{/snippet}\n{@render q()}{@render q()}`,
      );
      expect(errors.filter((e) => e.includes('asks for'))).toEqual([]);
    });

    it('errors on a pool that draw does not name, and on any pool without draw: { … }', () => {
      const named = bankPage(
        '{ draw: { basics: 1 } }',
        mc('b1', 'basics') + mc('x', 'typo'),
      );
      expect(named.errors).toContainEqual(
        expect.stringContaining(
          '<MultipleChoice> "x" names pool "typo", which quiz.draw does not list',
        ),
      );
      for (const quiz of ['{ draw: 1 }', '{ shuffle: true }']) {
        const { errors } = bankPage(quiz, mc('a') + mc('b', 'basics'));
        expect(errors).toContainEqual(
          expect.stringContaining(
            '<MultipleChoice> "b" names pool "basics", but quiz.draw is not { pool: count }',
          ),
        );
      }
    });
  });

  it('accepts valid quiz.feedbackMode and retryMode', () => {
    createValidProject(testRoot);
    writeFile(
      testRoot,
      'pages/01-section/01-lesson/page.svelte',
      `<script module>
export const pageConfig = { title: "Quiz", quiz: { feedbackMode: "immediate", retryMode: "incorrect-only" } };
</script>
<h1>Quiz</h1>`,
    );
    const { errors } = validateCourse(testRoot);
    expect(
      errors.filter(
        (e) => e.includes('feedbackMode') || e.includes('retryMode'),
      ),
    ).toHaveLength(0);
  });
});

// ---- Structure Validation ----

describe('structure validation', () => {
  it('errors on empty course (no pages dir)', () => {
    writeConfig(
      testRoot,
      `export default {
  title: "Test",
  navigation: { mode: "free" },
  completion: { mode: "percentage" },
  scoring: { passingScore: 70 },
  export: { standard: "web" },
};`,
    );
    const { errors } = validateCourse(testRoot);
    expect(errors).toContainEqual(expect.stringContaining('No pages found'));
  });

  it('errors on empty course (empty pages dir)', () => {
    writeConfig(
      testRoot,
      `export default {
  title: "Test",
  navigation: { mode: "free" },
  completion: { mode: "percentage" },
  scoring: { passingScore: 70 },
  export: { standard: "web" },
};`,
    );
    mkdirp(testRoot, 'pages');
    const { errors } = validateCourse(testRoot);
    expect(errors).toContainEqual(expect.stringContaining('No pages found'));
  });

  it('warns on stray .svelte file at pages root', () => {
    createValidProject(testRoot);
    writeFile(testRoot, 'pages/stray.svelte', '<p>Stray</p>');
    const { warnings } = validateCourse(testRoot);
    expect(warnings).toContainEqual(
      expect.stringContaining(
        'stray.svelte: this file is outside the section/lesson structure',
      ),
    );
  });

  it.each(['99-gone', '01-section/01-lesson/gone.svelte', 'gone.svelte'])(
    'skips the dangling symlink pages/%s',
    (entry) => {
      createValidProject(testRoot);
      symlinkSync(
        resolve(testRoot, 'missing'),
        resolve(testRoot, 'pages', entry),
        'junction',
      );
      const { errors, warnings } = validateCourse(testRoot);
      expect(errors).toEqual([]);
      expect(warnings).toContainEqual(
        expect.stringContaining(`pages/${entry}: symlink does not resolve`),
      );
    },
  );

  function expectLinkedPage(target: string, link: string, page = ''): void {
    createValidProject(testRoot);
    writeFile(
      testRoot,
      `${target}${page}`,
      '<script module>export const pageConfig = { extra: 1 };</script>',
    );
    symlinkSync(
      resolve(testRoot, target),
      resolve(testRoot, 'pages/01-section', link),
      'junction',
    );
    const { warnings } = validateCourse(testRoot);
    expect(warnings).toContainEqual(
      expect.stringContaining(`${link}${page}: unknown field pageConfig.extra`),
    );
    expect(warnings).not.toContainEqual(
      expect.stringContaining('symlink does not resolve'),
    );
  }

  // A junction needs no admin rights on Windows but only links folders.
  it.skipIf(process.platform === 'win32')(
    'walks a symlink that resolves as the file it points at',
    () => {
      expectLinkedPage('shared/linked.svelte', '01-lesson/linked.svelte');
    },
  );

  it('walks a symlink that resolves as the folder it points at', () => {
    expectLinkedPage('shared/lesson', '02-linked', '/linked.svelte');
  });

  it('skips a symlink that points at itself', () => {
    createValidProject(testRoot);
    const link = resolve(testRoot, 'pages/01-section/01-lesson/loop.svelte');
    symlinkSync(link, link, 'junction');
    const { errors, warnings } = validateCourse(testRoot);
    expect(errors).toEqual([]);
    expect(warnings).toContainEqual(
      expect.stringContaining('loop.svelte: symlink does not resolve'),
    );
  });

  it.each(['01-section/01-lesson/notes.txt', '01-section/.#page.svelte'])(
    'does not warn about the dangling symlink pages/%s, which the walker never takes',
    (entry) => {
      createValidProject(testRoot);
      symlinkSync(
        resolve(testRoot, 'missing'),
        resolve(testRoot, 'pages', entry),
        'junction',
      );
      const { errors, warnings } = validateCourse(testRoot);
      expect(errors).toEqual([]);
      expect(warnings).not.toContainEqual(
        expect.stringContaining('symlink does not resolve'),
      );
    },
  );

  it('treats section-level .svelte files as flat-mode pages', () => {
    createValidProject(testRoot);
    writeFile(
      testRoot,
      'pages/01-section/flat-page.svelte',
      titledPage('<p>Flat page</p>'),
    );
    const { errors, warnings } = validateCourse(testRoot);
    expect(errors).toEqual([]);
    expect(warnings).not.toContainEqual(
      expect.stringContaining(
        'flat-page.svelte: this file is outside the section/lesson structure',
      ),
    );
  });

  it('warns when a section has no pages', () => {
    createValidProject(testRoot);
    writeFile(
      testRoot,
      'pages/02-empty/_meta.js',
      'export default { title: "Empty" };',
    );
    const { warnings } = validateCourse(testRoot);
    expect(warnings).toContainEqual(
      expect.stringContaining(
        '02-empty: section has no pages, so it is left out of the course',
      ),
    );
  });

  it('warns about a lesson with no pages, once its section has pages', () => {
    createValidProject(testRoot);
    writeFile(
      testRoot,
      'pages/01-section/02-nested/deeper/page.svelte',
      titledPage('<p>Too deep</p>'),
    );
    writeFile(
      testRoot,
      'pages/02-empty/01-draft/_meta.js',
      'export default { title: "Draft" };',
    );
    const { warnings } = validateCourse(testRoot);
    expect(warnings).toContainEqual(
      'pages/01-section/02-nested: lesson has no pages, so it is left out of the course',
    );
    expect(warnings).not.toContainEqual(
      expect.stringContaining('01-draft: lesson has no pages'),
    );
  });

  it('warns on unlisted .svelte file in lesson', () => {
    createValidProject(testRoot);
    writeFile(
      testRoot,
      'pages/01-section/01-lesson/_meta.js',
      'export default { title: "Lesson", pages: ["page"] };',
    );
    writeFile(
      testRoot,
      'pages/01-section/01-lesson/extras.svelte',
      '<h1>Extra</h1>',
    );
    const { warnings } = validateCourse(testRoot);
    expect(warnings).toContainEqual(
      'pages/01-section/01-lesson/_meta.js: pages array does not list extras.svelte, so it is appended at the end',
    );
  });
});

// ---- Asset Validation ----

describe('asset reference validation', () => {
  it('warns on unresolved $assets reference', () => {
    createValidProject(testRoot);
    writeFile(
      testRoot,
      'pages/01-section/01-lesson/page.svelte',
      '<img src="$assets/missing.png" />',
    );
    const { warnings } = validateCourse(testRoot);
    expect(warnings).toContainEqual(
      expect.stringContaining(
        '"$assets/missing.png" not found in assets/ directory',
      ),
    );
  });

  it('does not warn when asset exists', () => {
    createValidProject(testRoot);
    writeFile(testRoot, 'assets/logo.png', 'fake-image');
    writeFile(
      testRoot,
      'pages/01-section/01-lesson/page.svelte',
      '<img src="$assets/logo.png" />',
    );
    const { warnings } = validateCourse(testRoot);
    expect(warnings.filter((w) => w.includes('$assets/logo.png'))).toHaveLength(
      0,
    );
  });

  it.each(['?raw', '#top', '?raw#top', '#top?raw'])(
    'strips a %s suffix before checking existence',
    (suffix) => {
      createValidProject(testRoot);
      writeFile(testRoot, 'assets/intro.txt', 'A transcript.');
      writeFile(
        testRoot,
        'pages/01-section/01-lesson/page.svelte',
        `<script>import intro from '$assets/intro.txt${suffix}';</script>`,
      );
      const { warnings } = validateCourse(testRoot);
      expect(
        warnings.filter((w) => w.includes('$assets/intro.txt')),
      ).toHaveLength(0);
    },
  );
});

// ---- Question Component Validation ----

describe('question component validation', () => {
  function writePage(content: string): void {
    writeFile(testRoot, 'pages/01-section/01-lesson/page.svelte', content);
  }

  it('errors when MultipleChoice is missing a required prop', () => {
    createValidProject(testRoot);
    writePage(
      `<script>import { MultipleChoice } from 'tessera-learn';</script>
<MultipleChoice question="Pick one" options={["a", "b"]} />`,
    );
    const { errors } = validateCourse(testRoot);
    expect(errors).toContainEqual(
      expect.stringContaining(
        '<MultipleChoice> is missing required prop "correct"',
      ),
    );
  });

  it('errors when MultipleChoice correct index is out of range', () => {
    createValidProject(testRoot);
    writePage(
      `<script>import { MultipleChoice } from 'tessera-learn';</script>
<MultipleChoice question="Q" options={["a", "b", "c"]} correct={5} />`,
    );
    const { errors } = validateCourse(testRoot);
    expect(errors).toContainEqual(
      expect.stringContaining('correct={5} is out of range for 3 options'),
    );
  });

  it('accepts a well-formed MultipleChoice', () => {
    createValidProject(testRoot);
    writePage(
      `<script>import { MultipleChoice } from 'tessera-learn';</script>
<MultipleChoice id="q1" question="Q" options={["a", "b", "c"]} correct={2} />`,
    );
    const { errors } = validateCourse(testRoot);
    expect(errors.filter((e) => e.includes('MultipleChoice'))).toHaveLength(0);
  });

  it('skips static checks when props are dynamic expressions', () => {
    createValidProject(testRoot);
    writePage(
      `<script>
  import { MultipleChoice } from 'tessera-learn';
  let opts = ["a", "b"];
  let answer = 9;
</script>
<MultipleChoice id="q1" question="Q" options={opts} correct={answer} />`,
    );
    const { errors } = validateCourse(testRoot);
    expect(errors.filter((e) => e.includes('MultipleChoice'))).toHaveLength(0);
  });

  it('errors when Sorting correct and items arrays differ in length', () => {
    createValidProject(testRoot);
    writePage(
      `<script>import { Sorting } from 'tessera-learn';</script>
<Sorting question="Q" items={["x", "y", "z"]} targets={["A", "B"]} correct={[0, 1]} />`,
    );
    const { errors } = validateCourse(testRoot);
    expect(errors).toContainEqual(
      expect.stringContaining('correct has 2 entries but items has 3'),
    );
  });

  it('errors when Sorting correct contains an out-of-range target index', () => {
    createValidProject(testRoot);
    writePage(
      `<script>import { Sorting } from 'tessera-learn';</script>
<Sorting question="Q" items={["x", "y"]} targets={["A", "B"]} correct={[0, 4]} />`,
    );
    const { errors } = validateCourse(testRoot);
    expect(errors).toContainEqual(
      expect.stringContaining('correct contains 4, out of range for 2 targets'),
    );
  });

  it('errors on duplicate question ids on the same page', () => {
    createValidProject(testRoot);
    writePage(
      `<script>import { MultipleChoice } from 'tessera-learn';</script>
<MultipleChoice id="q1" question="A" options={["a", "b"]} correct={0} />
<MultipleChoice id="q1" question="B" options={["a", "b"]} correct={1} />`,
    );
    const { errors } = validateCourse(testRoot);
    expect(errors).toContainEqual(
      expect.stringContaining('duplicate question id "q1"'),
    );
  });

  it('errors when a question has no id', () => {
    createValidProject(testRoot);
    writePage(
      `<script>import { MultipleChoice } from 'tessera-learn';</script>
<MultipleChoice question="What is water?" options={["a", "b"]} correct={0} />`,
    );
    const { errors } = validateCourse(testRoot);
    expect(errors).toContainEqual(
      expect.stringContaining('<MultipleChoice> is missing required prop "id"'),
    );
  });

  it('errors when a question has a blank or non-string id', () => {
    createValidProject(testRoot);
    writePage(
      `<script>import { MultipleChoice } from 'tessera-learn';
let a = {};</script>
<MultipleChoice id="" question="What is water?" options={["a", "b"]} correct={0} />
<MultipleChoice id="" question="What is ice?" options={["a", "b"]} correct={0} />
<MultipleChoice id=" " question="What is snow?" options={["a", "b"]} correct={0} />
<MultipleChoice id={''} question="What is fog?" options={["a", "b"]} correct={0} />
<MultipleChoice id={undefined} question="What is rain?" options={["a", "b"]} correct={0} />
<MultipleChoice id={null} question="What is hail?" options={["a", "b"]} correct={0} />
<MultipleChoice id={0} question="What is mist?" options={["a", "b"]} correct={0} />
<MultipleChoice id={1} question="What is dew?" options={["a", "b"]} correct={0} />
<MultipleChoice id question="What is frost?" options={["a", "b"]} correct={0} />
<MultipleChoice {...a} id="" question="What is sleet?" options={["a", "b"]} correct={0} />`,
    );
    const { errors } = validateCourse(testRoot);
    expect(
      errors.filter((e) =>
        e.includes('<MultipleChoice> id must be a string that is not blank'),
      ),
    ).toHaveLength(10);
    expect(errors.filter((e) => e.includes('duplicate'))).toHaveLength(0);
  });

  it('accepts a literal string id and leaves a dynamic one to the runtime', () => {
    createValidProject(testRoot);
    writePage(
      `<script>import { MultipleChoice } from 'tessera-learn';
let a = { id: 'planet' }; let n = 'moon';</script>
<MultipleChoice id={'water'} question="What is water?" options={["a", "b"]} correct={0} />
<MultipleChoice id={n} question="What is ice?" options={["a", "b"]} correct={0} />
<MultipleChoice id="q-{n}" question="What is snow?" options={["a", "b"]} correct={0} />
<MultipleChoice id="" {...a} question="What is fog?" options={["a", "b"]} correct={0} />`,
    );
    const { errors } = validateCourse(testRoot);
    expect(errors.filter((e) => e.includes('id must be'))).toHaveLength(0);
  });

  it('checks an id written as a literal in braces', () => {
    createValidProject(testRoot);
    writeStandardConfig('scorm12');
    writePage(
      `<script>import { MultipleChoice } from 'tessera-learn';</script>
<MultipleChoice id={'a-b'} question="What is water?" options={["a", "b"]} correct={0} />
<MultipleChoice id={"a-b"} question="What is ice?" options={["a", "b"]} correct={0} />`,
    );
    const { errors, warnings } = validateCourse(testRoot);
    expect(errors).toContainEqual(
      expect.stringContaining('duplicate question id "a-b"'),
    );
    expect(warnings).toContainEqual(
      expect.stringContaining('question id "a-b" will be rewritten'),
    );
  });

  it('skips the id check when a spread may supply one', () => {
    createValidProject(testRoot);
    writePage(
      `<script>import { MultipleChoice } from 'tessera-learn';
let a = {};</script>
<MultipleChoice question="What is water?" options={["a", "b"]} correct={0} {...a} />`,
    );
    const { errors } = validateCourse(testRoot);
    expect(errors.filter((e) => e.includes('"id"'))).toHaveLength(0);
  });

  it('errors when Matching is missing pairs', () => {
    createValidProject(testRoot);
    writePage(
      `<script>import { Matching } from 'tessera-learn';</script>
<Matching question="Match them" />`,
    );
    const { errors } = validateCourse(testRoot);
    expect(errors).toContainEqual(
      expect.stringContaining('<Matching> is missing required prop "pairs"'),
    );
  });

  it('errors when Matching pairs entries are malformed', () => {
    createValidProject(testRoot);
    writePage(
      `<script>import { Matching } from 'tessera-learn';</script>
<Matching question="Q" pairs={[{ left: "France" }]} />`,
    );
    const { errors } = validateCourse(testRoot);
    expect(errors).toContainEqual(
      expect.stringContaining(
        '<Matching> pairs must be an array of { left: string, right: string }',
      ),
    );
  });

  it('accepts well-formed Matching pairs', () => {
    createValidProject(testRoot);
    writePage(
      `<script>import { Matching } from 'tessera-learn';</script>
<Matching id="q1" question="Q" pairs={[{ left: "France", right: "Paris" }]} />`,
    );
    const { errors } = validateCourse(testRoot);
    expect(errors.filter((e) => e.includes('Matching'))).toHaveLength(0);
  });

  it('errors when FillInTheBlank answers is not a string or an array of strings', () => {
    createValidProject(testRoot);
    writePage(
      `<script>import { FillInTheBlank } from 'tessera-learn';</script>
<FillInTheBlank question="Q" answers={["Oxygen", 8]} />
<FillInTheBlank question="R" answers={8} />
<FillInTheBlank question="S" answers />
<FillInTheBlank question="T" answers={undefined} />`,
    );
    const { errors } = validateCourse(testRoot);
    expect(
      errors.filter((e) =>
        e.includes(
          '<FillInTheBlank> answers must be a string or an array of strings',
        ),
      ),
    ).toHaveLength(4);
  });

  it('errors when FillInTheBlank answers is empty or all blank', () => {
    createValidProject(testRoot);
    writePage(
      `<script>import { FillInTheBlank } from 'tessera-learn';</script>
<FillInTheBlank question="Q" answers={[]} />
<FillInTheBlank question="R" answers=" " />
<FillInTheBlank question="S" answers={['', ' ']} />`,
    );
    const { errors, warnings } = validateCourse(testRoot);
    expect(
      errors.filter((e) =>
        e.includes('<FillInTheBlank> answers must not be empty'),
      ),
    ).toHaveLength(3);
    expect(warnings.filter((w) => w.includes('FillInTheBlank'))).toHaveLength(
      0,
    );
  });

  it('accepts a single FillInTheBlank answer string', () => {
    createValidProject(testRoot);
    writePage(
      `<script>import { FillInTheBlank } from 'tessera-learn';</script>
<FillInTheBlank id="q1" question="Q" answers="Oxygen" />
<FillInTheBlank id="q2" question="R" answers={'Oxygen'} />`,
    );
    const { errors, warnings } = validateCourse(testRoot);
    expect(errors.filter((e) => e.includes('FillInTheBlank'))).toHaveLength(0);
    expect(warnings.filter((w) => w.includes('FillInTheBlank'))).toHaveLength(
      0,
    );
  });

  it('warns when a question weight is a string', () => {
    createValidProject(testRoot);
    writePage(
      `<script>import { MultipleChoice } from 'tessera-learn';</script>
<MultipleChoice question="Q" options={["a", "b"]} correct={0} weight="2" />`,
    );
    const { warnings } = validateCourse(testRoot);
    expect(warnings).toContainEqual(
      expect.stringContaining(
        'weight="2" is a string and is ignored (treated as 1)',
      ),
    );
  });

  it('warns when a question weight is non-finite', () => {
    createValidProject(testRoot);
    writePage(
      `<script>import { MultipleChoice } from 'tessera-learn';</script>
<MultipleChoice question="Q" options={["a", "b"]} correct={0} weight={Infinity} />`,
    );
    const { warnings } = validateCourse(testRoot);
    expect(warnings).toContainEqual(
      expect.stringContaining(
        'weight Infinity is not a positive finite number and is ignored',
      ),
    );
  });

  it('warns when a question weight is not positive', () => {
    createValidProject(testRoot);
    writePage(
      `<script>import { MultipleChoice } from 'tessera-learn';</script>
<MultipleChoice question="Q" options={["a", "b"]} correct={0} weight={0} />`,
    );
    const { warnings } = validateCourse(testRoot);
    expect(warnings).toContainEqual(
      expect.stringContaining(
        'weight 0 is not a positive finite number and is ignored',
      ),
    );
  });

  it('accepts a positive numeric weight', () => {
    createValidProject(testRoot);
    writePage(
      `<script>import { MultipleChoice } from 'tessera-learn';</script>
<MultipleChoice question="Q" options={["a", "b"]} correct={0} weight={2} />`,
    );
    const { errors, warnings } = validateCourse(testRoot);
    expect(
      [...errors, ...warnings].filter((m) => m.includes('weight')),
    ).toHaveLength(0);
  });

  it('warns when MultipleChoice optionFeedback has more entries than options', () => {
    createValidProject(testRoot);
    writePage(
      `<script>import { MultipleChoice } from 'tessera-learn';</script>
<MultipleChoice question="Q" options={["a", "b"]} correct={0} optionFeedback={["x", "y", "z"]} />`,
    );
    const { warnings } = validateCourse(testRoot);
    expect(warnings).toContainEqual(
      expect.stringContaining(
        'optionFeedback has 3 entries but only 2 options',
      ),
    );
  });

  it('does not warn when optionFeedback is shorter than options', () => {
    createValidProject(testRoot);
    writePage(
      `<script>import { MultipleChoice } from 'tessera-learn';</script>
<MultipleChoice question="Q" options={["a", "b", "c"]} correct={0} optionFeedback={["x"]} />`,
    );
    const { warnings } = validateCourse(testRoot);
    expect(warnings.filter((w) => w.includes('optionFeedback'))).toHaveLength(
      0,
    );
  });

  it.each([
    ['my question', 'my_question', 'scorm12', 'SCORM 1.2'],
    ['café', 'cafe', 'scorm12', 'SCORM 1.2'],
    ['my question', 'my_question', 'scorm2004', 'SCORM 2004'],
    ['urn:q1', 'urn_q1', 'scorm2004', 'SCORM 2004'],
    ['q🚀', 'q', 'scorm2004', 'SCORM 2004'],
  ])(
    'warns when question id %s will be rewritten to %s under %s',
    (id, recorded, standard, name) => {
      createValidProject(testRoot);
      writeStandardConfig(standard);
      writePage(
        `<script>import { MultipleChoice } from 'tessera-learn';</script>
<MultipleChoice id="${id}" question="Q" options={["a", "b"]} correct={0} />`,
      );
      const { warnings } = validateCourse(testRoot);
      expect(warnings).toContainEqual(
        expect.stringContaining(
          `question id "${id}" will be rewritten to "${recorded}" for ${name}; use only ASCII letters, digits and underscores`,
        ),
      );
    },
  );

  it.each([
    ['scorm12', 'SCORM 1.2', 'q-1'],
    ['scorm2004', 'SCORM 2004', 'q 1'],
  ])('errors on a %s sanitized id collision', (standard, name, id) => {
    createValidProject(testRoot);
    writeStandardConfig(standard);
    writePage(
      `<script>import { MultipleChoice } from 'tessera-learn';</script>
<MultipleChoice id="${id}" question="A" options={["a", "b"]} correct={0} />
<MultipleChoice id="q_1" question="B" options={["a", "b"]} correct={1} />`,
    );
    const { errors } = validateCourse(testRoot);
    expect(errors).toContainEqual(
      expect.stringContaining(
        `collides with a prior id after ${name} sanitization ("q_1")`,
      ),
    );
  });

  it.each([
    ['web', 'my question'],
    ['cmi5', 'my question'],
    ['xapi', 'my question'],
    ['scorm2004', 'q-planet.café'],
  ])('does not flag id rewrites under %s for %s', (standard, id) => {
    createValidProject(testRoot);
    writeStandardConfig(standard);
    writePage(
      `<script>import { MultipleChoice } from 'tessera-learn';</script>
<MultipleChoice id="${id}" question="Q" options={["a", "b"]} correct={0} />`,
    );
    const { warnings } = validateCourse(testRoot);
    expect(
      warnings.filter((w) => w.includes('will be rewritten')),
    ).toHaveLength(0);
  });

  it('warns about more than 36 options, pairs, items or targets under SCORM 1.2, and 36 pairs or items under SCORM 2004', () => {
    const list = (f: (i: number) => unknown) =>
      JSON.stringify(Array.from({ length: 37 }, (_, i) => f(i)));
    createValidProject(testRoot);
    writePage(
      `<script>import { MultipleChoice, Matching, Sorting } from 'tessera-learn';</script>
<MultipleChoice id="q1" question="Q" options={${list((i) => `o${i}`)}} correct={0} />
<Matching id="q2" question="Q" pairs={${list((i) => ({ left: `l${i}`, right: `r${i}` }))}} />
<Sorting id="q3" question="Q" items={${list((i) => `i${i}`)}} targets={${list((i) => `t${i}`)}} correct={${list((i) => i)}} />`,
    );
    const tooMany = (w: string) => w.includes('has 37 ');
    expect(validateCourse(testRoot).warnings.filter(tooMany)).toHaveLength(0);
    writeStandardConfig('scorm12');
    expect(validateCourse(testRoot).warnings.filter(tooMany)).toEqual([
      expect.stringContaining(
        '<MultipleChoice> has 37 options but SCORM 1.2 records at most 36; any response or correct answer that uses one past the 36th',
      ),
      expect.stringContaining(
        '<Matching> has 37 pairs but SCORM 1.2 records at most 36; every response and correct answer',
      ),
      expect.stringContaining(
        '<Sorting> has 37 items but SCORM 1.2 records at most 36; every response',
      ),
      expect.stringContaining(
        '<Sorting> has 37 targets but SCORM 1.2 records at most 36; any response',
      ),
    ]);
    writeStandardConfig('scorm2004');
    expect(validateCourse(testRoot).warnings.filter(tooMany)).toEqual([
      expect.stringContaining(
        '<Matching> has 37 pairs but SCORM 2004 records at most 36; every response and correct answer',
      ),
      expect.stringContaining(
        '<Sorting> has 37 items but SCORM 2004 records at most 36; every response',
      ),
    ]);
  });

  it.each([
    ['web', null],
    ['xapi', null],
    ['cmi5', null],
    [
      'scorm2004',
      '"q1" has 2 correct answer(s) over the 250 characters SCORM 2004 records',
    ],
    [
      'scorm12',
      '"q1" has 1 correct answer(s) over the 255 characters SCORM 1.2 records',
    ],
  ])('warns about over-long fill-in answers under %s', (standard, warning) => {
    createValidProject(testRoot);
    writeStandardConfig(standard);
    writePage(
      `<script>import { FillInTheBlank } from 'tessera-learn';</script>
<FillInTheBlank id="q1" question="Q" answers={["ok", "${'x'.repeat(251)}", "${'x'.repeat(256)}"]} />`,
    );
    expect(
      validateCourse(testRoot).warnings.filter((w) =>
        w.includes('<FillInTheBlank> "q1" has'),
      ),
    ).toEqual(warning ? [expect.stringContaining(warning)] : []);
  });

  it('skips the fill-in cap check for answers a later spread may replace', () => {
    createValidProject(testRoot);
    writeStandardConfig('scorm12');
    writePage(
      `<script>import { FillInTheBlank } from 'tessera-learn';</script>
<FillInTheBlank answers={["${'x'.repeat(256)}"]} {...cfg} id="q1" question="Q" />`,
    );
    expect(
      validateCourse(testRoot).warnings.filter((w) =>
        w.includes('<FillInTheBlank> "q1" has'),
      ),
    ).toEqual([]);
  });

  it.each([
    ['web', false],
    ['scorm12', false],
    ['scorm2004', true],
    ['xapi', true],
    ['cmi5', true],
  ])(
    'warns about a fill-in answer starting with a delimiter under %s',
    (standard, warns) => {
      createValidProject(testRoot);
      writeStandardConfig(standard);
      writePage(
        `<script>import { FillInTheBlank } from 'tessera-learn';</script>
<FillInTheBlank id="q1" question="Q" answers={["{case_matters=true}Paris", "Rome"]} />`,
      );
      expect(
        validateCourse(testRoot).warnings.filter((w) =>
          w.includes('<FillInTheBlank> "q1" has'),
        ),
      ).toEqual(
        warns
          ? [
              expect.stringMatching(
                /"q1" has 1 correct answer\(s\) starting with \{lang=\}.* reads as a delimiter or rejects; they are graded but left out/,
              ),
            ]
          : [],
      );
    },
  );

  it('does not count the case-sensitive prefix toward the fill-in cap', () => {
    createValidProject(testRoot);
    writeStandardConfig('scorm2004');
    writePage(
      `<script>import { FillInTheBlank } from 'tessera-learn';</script>
<FillInTheBlank caseSensitive id="q1" question="Q" answers={["${'x'.repeat(250)}"]} />`,
    );
    expect(
      validateCourse(testRoot).warnings.filter((w) =>
        w.includes('<FillInTheBlank> "q1" has'),
      ),
    ).toEqual([]);
  });

  it.each([
    ['web', null],
    ['xapi', null],
    ['cmi5', null],
    [
      'scorm2004',
      '"q1" has 11 correct answers but SCORM 2004 records at most 10',
    ],
    ['scorm12', '"q1" has 11 correct answers but SCORM 1.2 records at most 10'],
  ])(
    'warns about fill-in answers past the count cap under %s',
    (standard, warning) => {
      createValidProject(testRoot);
      writeStandardConfig(standard);
      const answers = Array.from({ length: 11 }, (_, n) => `"a${n}"`);
      writePage(
        `<script>import { FillInTheBlank } from 'tessera-learn';</script>
<FillInTheBlank id="q1" question="Q" answers={[${answers}]} />
<FillInTheBlank id="q2" question="Q" answers={[${answers.slice(1)}, "${'x'.repeat(256)}"]} />
<FillInTheBlank id="q3" question="Q" answers={[${answers.slice(1)}, ""]} />`,
      );
      expect(
        validateCourse(testRoot).warnings.filter((w) =>
          w.includes('answers but'),
        ),
      ).toEqual(warning ? [expect.stringContaining(warning)] : []);
    },
  );

  it('warns about a single fill-in answer string over 255 characters', () => {
    createValidProject(testRoot);
    writeStandardConfig('scorm12');
    const long = 'x'.repeat(256);
    writePage(
      `<script>import { FillInTheBlank } from 'tessera-learn';</script>
<FillInTheBlank id="q1" question="Q" answers="${long}" />
<FillInTheBlank id="q2" question="Q" answers={"${long}"} />`,
    );
    expect(
      validateCourse(testRoot).warnings.filter((w) =>
        w.includes('has 1 correct answer(s) over the 255 characters'),
      ),
    ).toHaveLength(2);
  });

  it('does not double-report a raw duplicate as a SCORM 1.2 collision', () => {
    createValidProject(testRoot);
    writeStandardConfig('scorm12');
    writePage(
      `<script>import { MultipleChoice } from 'tessera-learn';</script>
<MultipleChoice id="q1" question="A" options={["a", "b"]} correct={0} />
<MultipleChoice id="q1" question="B" options={["a", "b"]} correct={1} />`,
    );
    const { errors } = validateCourse(testRoot);
    expect(
      errors.filter((e) => e.includes('duplicate question id')),
    ).toHaveLength(1);
    expect(
      errors.filter((e) => e.includes('after SCORM 1.2 sanitization')),
    ).toHaveLength(0);
  });
});

// ---- Contract Bypass Detection ----

describe('contract bypass detection', () => {
  function writePage(content: string): void {
    writeFile(testRoot, 'pages/01-section/01-lesson/page.svelte', content);
  }

  it('errors when a page dispatches tessera-quiz-complete directly', () => {
    createValidProject(testRoot);
    writePage(
      `<script>
  function fakeSubmit(el) {
    el.dispatchEvent(new CustomEvent('tessera-quiz-complete', { detail: {} }));
  }
</script>
<h1>Page</h1>`,
    );
    const { errors } = validateCourse(testRoot);
    expect(errors).toContainEqual(
      expect.stringContaining('dispatches "tessera-quiz-complete" directly'),
    );
  });

  it('errors when a page imports from tessera-learn/runtime/*', () => {
    createValidProject(testRoot);
    writePage(
      `<script>
  import { something } from 'tessera-learn/runtime/hooks.svelte.js';
</script>
<h1>Page</h1>`,
    );
    const { errors } = validateCourse(testRoot);
    expect(errors).toContainEqual(
      expect.stringContaining('imports from tessera-learn/runtime/*'),
    );
  });

  it('errors on contract bypass in root quiz.svelte', () => {
    createValidProject(testRoot);
    writeFile(
      testRoot,
      'quiz.svelte',
      `<script>
  import { internal } from 'tessera-learn/runtime/hooks.svelte.js';
</script>`,
    );
    const { errors } = validateCourse(testRoot);
    expect(errors).toContainEqual(
      expect.stringContaining(
        'quiz.svelte: imports from tessera-learn/runtime/*',
      ),
    );
  });

  it('warns on a quiz page with no questions', () => {
    createValidProject(testRoot);
    writePage(
      `<script module>
export const pageConfig = { title: "Quiz", quiz: { graded: true } };
</script>
<h1>Empty quiz</h1>`,
    );
    const { warnings } = validateCourse(testRoot);
    expect(warnings).toContainEqual(
      expect.stringContaining(
        'quiz page has no question components or useQuestion() calls',
      ),
    );
  });

  it('warns on a quiz page that shows a local import only as text', () => {
    createValidProject(testRoot);
    writePage(
      `<script module>
export const pageConfig = { title: "Quiz", quiz: { graded: true } };
</script>
<h1>Empty quiz</h1>
<pre><code>import Widget from "./Widget.svelte"</code></pre>`,
    );
    const { warnings } = validateCourse(testRoot);
    expect(warnings).toContainEqual(
      expect.stringContaining(
        'quiz page has no question components or useQuestion() calls',
      ),
    );
  });

  it('warns when a declared graded page has only practice questions', () => {
    createValidProject(testRoot);
    writePage(
      `<script module>
export const pageConfig = { title: "Exam", graded: true };
</script>
<script>
  import { useQuestion } from 'tessera-learn';
  const q = useQuestion({ id: 'q1', response: () => ({ response: 'a' }) });
</script>
<h1>Exam</h1>`,
    );
    const { warnings } = validateCourse(testRoot);
    expect(warnings).toContainEqual(
      expect.stringContaining('no question on the page is graded'),
    );
  });

  it('accepts a declared graded page with a graded question', () => {
    createValidProject(testRoot);
    writePage(
      `<script module>
export const pageConfig = { title: "Exam", graded: true };
</script>
<script>
  import { useQuestion } from 'tessera-learn';
  const q = useQuestion({
    id: 'q1',
    graded: true,
    response: () => ({ response: 'a' }),
  });
</script>
<h1>Exam</h1>`,
    );
    const { warnings } = validateCourse(testRoot);
    expect(warnings).not.toContainEqual(
      expect.stringContaining('no question on the page is graded'),
    );
  });

  it('does not warn when graded is a variable the build cannot read', () => {
    createValidProject(testRoot);
    writePage(
      `<script module>
export const pageConfig = { title: "Exam", graded: true };
</script>
<script>
  import { useQuestion } from 'tessera-learn';
  let isFinal = true;
  const q = useQuestion({
    id: 'q1',
    graded: isFinal,
    response: () => ({ response: 'a' }),
  });
</script>
<h1>Exam</h1>`,
    );
    const { warnings } = validateCourse(testRoot);
    expect(warnings).not.toContainEqual(
      expect.stringContaining('no question on the page is graded'),
    );
  });

  it('warns when a graded: true literal sits outside the useQuestion call', () => {
    createValidProject(testRoot);
    writePage(
      `<script module>
export const pageConfig = { title: "Exam", graded: true };
</script>
<script>
  import { useQuestion } from 'tessera-learn';
  const q = useQuestion({ id: 'q1', response: () => ({ response: 'a' }) });
  const settings = { graded: true };
</script>
<h1>Exam</h1>`,
    );
    const { warnings } = validateCourse(testRoot);
    expect(warnings).toContainEqual(
      expect.stringContaining('no question on the page is graded'),
    );
  });

  it.each([
    'graded=""',
    'graded={0}',
    'graded={undefined}',
    '{...q} graded={false}',
  ])('warns when the only question component has %s', (attr) => {
    createValidProject(testRoot);
    writePage(
      `<script module>
export const pageConfig = { title: "Exam", graded: true };
</script>
<script>
  import { MultipleChoice } from 'tessera-learn';
</script>
<MultipleChoice question="Q" options={["a", "b"]} correct={0} ${attr} />`,
    );
    const { warnings } = validateCourse(testRoot);
    expect(warnings).toContainEqual(
      expect.stringContaining('no question on the page is graded'),
    );
  });

  it('accepts a graded question component whose props contain a > sign', () => {
    createValidProject(testRoot);
    writePage(
      `<script module>
export const pageConfig = { title: "Exam", graded: true };
</script>
<script>
  import { MultipleChoice } from 'tessera-learn';
  let threshold = 1;
</script>
<MultipleChoice question={threshold > 0 ? "A" : "B"} options={["a", "b"]} correct={0} graded />`,
    );
    const { warnings } = validateCourse(testRoot);
    expect(warnings).not.toContainEqual(
      expect.stringContaining('no question on the page is graded'),
    );
  });

  it('errors on a graded question component on an undeclared page', () => {
    createValidProject(testRoot);
    writePage(
      `<script module>
export const pageConfig = { title: "Check" };
</script>
<script>
  import { MultipleChoice } from 'tessera-learn';
</script>
<MultipleChoice question="A" options={["a", "b"]} correct={0} graded />`,
    );
    const { errors } = validateCourse(testRoot);
    expect(errors).toContainEqual(
      expect.stringContaining('pageConfig does not declare graded: true'),
    );
  });

  it('errors on a graded useQuestion on an undeclared page', () => {
    createValidProject(testRoot);
    writePage(
      `<script module>
export const pageConfig = { title: "Check" };
</script>
<script>
  import { useQuestion } from 'tessera-learn';
  const q = useQuestion({
    id: 'q1',
    graded: true,
    response: () => ({ response: 'a' }),
  });
</script>
<h1>Check</h1>`,
    );
    const { errors } = validateCourse(testRoot);
    expect(errors).toContainEqual(
      expect.stringContaining('pageConfig does not declare graded: true'),
    );
  });

  it('does not error on an undeclared page whose graded flag is a variable', () => {
    createValidProject(testRoot);
    writePage(
      `<script module>
export const pageConfig = { title: "Check" };
</script>
<script>
  import { MultipleChoice } from 'tessera-learn';
  let isFinal = false;
</script>
<MultipleChoice question="A" options={["a", "b"]} correct={0} graded={isFinal} />`,
    );
    const { errors } = validateCourse(testRoot);
    expect(errors).not.toContainEqual(
      expect.stringContaining('pageConfig does not declare graded: true'),
    );
  });

  it('warns when the only non-package import is a package subpath', () => {
    createValidProject(testRoot);
    writePage(
      `<script module>
export const pageConfig = { title: "Exam", graded: true };
</script>
<script>
  import { useQuestion } from 'tessera-learn';
  import { interactionFormat } from 'tessera-learn/runtime/interaction-format.js';
  const q = useQuestion({ id: 'q1', response: () => ({ response: 'a' }) });
</script>
<h1>Exam</h1>`,
    );
    const { warnings } = validateCourse(testRoot);
    expect(warnings).toContainEqual(
      expect.stringContaining('no question on the page is graded'),
    );
  });

  it('errors when a declared graded page carries an ungraded quiz', () => {
    createValidProject(testRoot);
    writePage(
      `<script module>
export const pageConfig = { title: "Exam", graded: true, quiz: {} };
</script>
<h1>Exam</h1>`,
    );
    const { errors } = validateCourse(testRoot);
    expect(errors).toContainEqual(
      expect.stringContaining('quiz page whose quiz is not graded'),
    );
  });

  it('errors on a declared graded practice quiz page even when a question is marked graded', () => {
    createValidProject(testRoot);
    writePage(
      `<script module>
export const pageConfig = { title: "Lesson", graded: true, quiz: { graded: false } };
</script>
<script>
  import { useQuestion } from 'tessera-learn';
  const q = useQuestion({
    id: 'q1',
    graded: true,
    response: () => ({ response: 'a' }),
  });
</script>
<h1>Lesson</h1>`,
    );
    const { errors } = validateCourse(testRoot);
    expect(errors).toContainEqual(
      expect.stringContaining('quiz page whose quiz is not graded'),
    );
  });

  it('accepts a graded question built through an aliased useQuestion', () => {
    createValidProject(testRoot);
    writePage(
      `<script module>
export const pageConfig = { title: "Exam", graded: true };
</script>
<script>
  import { useQuestion as ask } from 'tessera-learn';
  const q = ask({ id: 'q1', graded: true, response: () => ({ response: 'a' }) });
</script>
<h1>Exam</h1>
<p>{q.id}</p>`,
    );
    const { warnings } = validateCourse(testRoot);
    expect(warnings).toEqual([]);
  });

  it('accepts a graded question built in a local helper module', () => {
    createValidProject(testRoot);
    writeFile(
      testRoot,
      'pages/01-section/01-lesson/questions.svelte.js',
      `import { useQuestion } from 'tessera-learn';
export function examQuestion(id) {
  return useQuestion({ id, graded: true, response: () => ({ response: 'a' }) });
}`,
    );
    writePage(
      `<script module>
export const pageConfig = { title: "Exam", graded: true };
</script>
<script>
  import { useQuestion } from 'tessera-learn';
  import { examQuestion } from './questions.svelte.js';
  const practice = useQuestion({
    id: 'p1',
    response: () => ({ response: 'a' }),
  });
  const q = examQuestion('q1');
</script>
<h1>Exam</h1>`,
    );
    const { warnings } = validateCourse(testRoot);
    expect(warnings).not.toContainEqual(
      expect.stringContaining('no question on the page is graded'),
    );
  });

  it('accepts a graded question built through a namespaced useQuestion', () => {
    createValidProject(testRoot);
    writePage(
      `<script module>
export const pageConfig = { title: "Exam", graded: true };
</script>
<script>
  import * as tessera from 'tessera-learn';
  const q = tessera.useQuestion({ id: 'q1', graded: true, response: () => ({ response: 'a' }) });
</script>
<h1>Exam</h1>`,
    );
    const { warnings } = validateCourse(testRoot);
    expect(warnings).toEqual([]);
  });

  it('does not warn when a computed key hides the graded option', () => {
    createValidProject(testRoot);
    writePage(
      `<script module>
export const pageConfig = { title: "Exam", graded: true };
</script>
<script>
  import { useQuestion } from 'tessera-learn';
  const key = 'graded';
  const q = useQuestion({ id: 'q1', [key]: true, response: () => ({ response: 'a' }) });
</script>
<h1>Exam</h1>`,
    );
    const { warnings } = validateCourse(testRoot);
    expect(warnings).not.toContainEqual(
      expect.stringContaining('no question on the page is graded'),
    );
  });

  it('accepts a graded widget imported through $shared', () => {
    createValidProject(testRoot);
    writePage(
      `<script module>
export const pageConfig = { title: "Exam", graded: true };
</script>
<script>
  import ExamQuestion from '$shared/ExamQuestion.svelte';
</script>
<h1>Exam</h1>
<ExamQuestion />`,
    );
    const { warnings } = validateCourse(testRoot);
    expect(warnings).toEqual([]);
  });

  it('still warns when the only relative import cannot hold a question', () => {
    createValidProject(testRoot);
    writeFile(
      testRoot,
      'pages/01-section/01-lesson/copy.json',
      '{ "intro": "hi" }',
    );
    writePage(
      `<script module>
export const pageConfig = { title: "Exam", graded: true };
</script>
<script>
  import { useQuestion } from 'tessera-learn';
  import copy from './copy.json';
  const q = useQuestion({ id: 'q1', response: () => ({ response: 'a' }) });
</script>
<h1>Exam</h1>`,
    );
    const { warnings } = validateCourse(testRoot);
    expect(warnings).toContainEqual(
      expect.stringContaining('no question on the page is graded'),
    );
  });

  it('accepts a graded built-in question component', () => {
    createValidProject(testRoot);
    writePage(
      `<script module>
export const pageConfig = { title: "Exam", graded: true };
</script>
<script>
  import { MultipleChoice } from 'tessera-learn';
</script>
<h1>Exam</h1>
<MultipleChoice graded question="Pick one" options={['a', 'b']} correct={0} />`,
    );
    const { warnings } = validateCourse(testRoot);
    expect(warnings).not.toContainEqual(
      expect.stringContaining('no question on the page is graded'),
    );
  });

  it('warns when a built-in question component is left as practice', () => {
    createValidProject(testRoot);
    writePage(
      `<script module>
export const pageConfig = { title: "Exam", graded: true };
</script>
<script>
  import { MultipleChoice } from 'tessera-learn';
</script>
<h1>Exam</h1>
<MultipleChoice question="Pick one" options={['a', 'b']} correct={0} />`,
    );
    const { warnings } = validateCourse(testRoot);
    expect(warnings).toContainEqual(
      expect.stringContaining('no question on the page is graded'),
    );
  });

  it('accepts a graded quiz page that also declares graded', () => {
    createValidProject(testRoot);
    writePage(
      `<script module>
export const pageConfig = { title: "Exam", graded: true, quiz: { graded: true } };
</script>
<h1>Exam</h1>`,
    );
    const { errors } = validateCourse(testRoot);
    expect(errors).not.toContainEqual(
      expect.stringContaining('quiz page whose quiz is not graded'),
    );
  });

  it('warns on a graded page under completion.mode "manual"', () => {
    createValidProject(testRoot);
    writeConfig(
      testRoot,
      `export default {
  title: "Test Course",
  id: "test-course",
  version: "1.0.0",
  export: { standard: "scorm12" },
  completion: { mode: "manual" },
};`,
    );
    writePage(
      `<script module>
export const pageConfig = { title: "Exam", graded: true };
</script>
<script>import { MultipleChoice } from 'tessera-learn';</script>
<MultipleChoice question="Q" options={["a", "b"]} correct={0} />`,
    );
    const { warnings } = validateCourse(testRoot);
    expect(warnings).toContainEqual(
      expect.stringContaining(
        'the page is graded under completion.mode: "manual"',
      ),
    );
  });

  it('warns on a graded page with no questions', () => {
    createValidProject(testRoot);
    writePage(
      `<script module>
export const pageConfig = { title: "Exam", graded: true };
</script>
<h1>Empty exam</h1>`,
    );
    const { warnings } = validateCourse(testRoot);
    expect(warnings).toContainEqual(
      expect.stringContaining(
        'graded page has no question components or useQuestion() calls',
      ),
    );
  });

  it('does not warn when a quiz page has a question component', () => {
    createValidProject(testRoot);
    writePage(
      `<script module>
export const pageConfig = { title: "Quiz", quiz: { graded: true } };
</script>
<script>import { MultipleChoice } from 'tessera-learn';</script>
<MultipleChoice question="Q" options={["a", "b"]} correct={0} />`,
    );
    const { warnings } = validateCourse(testRoot);
    expect(
      warnings.filter((w) => w.includes('quiz page has no question')),
    ).toHaveLength(0);
  });

  it('does not warn when a quiz page uses useQuestion directly', () => {
    createValidProject(testRoot);
    writePage(
      `<script module>
export const pageConfig = { title: "Quiz", quiz: { graded: true } };
</script>
<script>
  import { useQuestion } from 'tessera-learn';
  const q = useQuestion({ id: 'q1', response: () => ({ type: 'other', response: [] }) });
</script>
<h1>Custom question</h1>`,
    );
    const { warnings } = validateCourse(testRoot);
    expect(
      warnings.filter((w) => w.includes('quiz page has no question')),
    ).toHaveLength(0);
  });

  it('does not warn when a quiz page imports a custom .svelte widget', () => {
    createValidProject(testRoot);
    writePage(
      `<script module>
export const pageConfig = { title: "Quiz", quiz: { graded: true } };
</script>
<script>
  import CustomRound from '../components/CustomRound.svelte';
</script>
{#each [1, 2, 3] as i}<CustomRound {i} />{/each}`,
    );
    const { warnings } = validateCourse(testRoot);
    expect(
      warnings.filter((w) => w.includes('quiz page has no question')),
    ).toHaveLength(0);
  });
});

// ---- Cross-Cutting Validation ----

describe('cross-cutting validation', () => {
  it('errors when completion.mode is "quiz" but no graded quizzes exist', () => {
    createValidProject(testRoot);
    writeConfig(
      testRoot,
      `export default {
  title: "Test",
  navigation: { mode: "free" },
  completion: { mode: "quiz" },
  scoring: { passingScore: 70 },
  export: { standard: "web" },
};`,
    );
    const { errors } = validateCourse(testRoot);
    expect(errors).toContainEqual(
      expect.stringContaining(
        'completion.mode is "quiz" but no pages declare quiz: { graded: true } or graded: true',
      ),
    );
  });

  it('no error when completion.mode is "quiz" and graded quiz exists', () => {
    createValidProject(testRoot);
    writeConfig(
      testRoot,
      `export default {
  title: "Test",
  navigation: { mode: "free" },
  completion: { mode: "quiz" },
  scoring: { passingScore: 70 },
  export: { standard: "web" },
};`,
    );
    writeFile(
      testRoot,
      'pages/01-section/01-lesson/page.svelte',
      `<script module>
export const pageConfig = { title: "Quiz", quiz: { graded: true } };
</script>
<h1>Quiz</h1>`,
    );
    const { errors } = validateCourse(testRoot);
    expect(
      errors.filter((e) => e.includes('completion.mode is "quiz"')),
    ).toHaveLength(0);
  });

  it('warns when completion.mode is "quiz" but passingScore is unset', () => {
    createValidProject(testRoot);
    writeConfig(
      testRoot,
      `export default {
  title: "Test",
  navigation: { mode: "free" },
  completion: { mode: "quiz" },
  export: { standard: "web" },
};`,
    );
    writeFile(
      testRoot,
      'pages/01-section/01-lesson/page.svelte',
      `<script module>
export const pageConfig = { title: "Quiz", quiz: { graded: true } };
</script>
<h1>Quiz</h1>`,
    );
    const { warnings } = validateCourse(testRoot);
    expect(warnings).toContainEqual(
      expect.stringContaining(
        'scoring.passingScore is not set, so it defaults to 70%',
      ),
    );
  });

  it('does not nudge when passingScore is set explicitly under quiz mode', () => {
    createValidProject(testRoot);
    writeConfig(
      testRoot,
      `export default {
  title: "Test",
  navigation: { mode: "free" },
  completion: { mode: "quiz" },
  scoring: { passingScore: 80 },
  export: { standard: "web" },
};`,
    );
    writeFile(
      testRoot,
      'pages/01-section/01-lesson/page.svelte',
      `<script module>
export const pageConfig = { title: "Quiz", quiz: { graded: true } };
</script>
<h1>Quiz</h1>`,
    );
    const { warnings } = validateCourse(testRoot);
    expect(
      warnings.filter((w) => w.includes('passingScore is not set')),
    ).toHaveLength(0);
  });

  it.each([
    ['scorm12', 4096],
    ['scorm2004', 64000],
  ])('warns on %s with high page count', (standard, limit) => {
    // Create a project with many pages
    writeStandardConfig(standard);
    mkdirp(testRoot, 'assets');
    mkdirp(testRoot, 'pages', '01-section', '01-lesson');
    writeFile(
      testRoot,
      'pages/01-section/_meta.js',
      'export default { title: "Section" };',
    );
    writeFile(
      testRoot,
      'pages/01-section/01-lesson/_meta.js',
      'export default { title: "Lesson" };',
    );

    // Create 1000 pages to trigger the warning
    for (let i = 0; i < 1000; i++) {
      writeFile(
        testRoot,
        `pages/01-section/01-lesson/page-${String(i).padStart(4, '0')}.svelte`,
        `<h1>Page ${i}</h1>`,
      );
    }

    const { warnings } = validateCourse(testRoot);
    expect(warnings).toContainEqual(
      expect.stringContaining(`may exceed the ${limit}-byte limit`),
    );
  });

  it('no SCORM 1.2 warning for small course', () => {
    createValidProject(testRoot);
    writeStandardConfig('scorm12');
    const { warnings } = validateCourse(testRoot);
    expect(warnings.filter((w) => w.includes('SCORM 1.2'))).toHaveLength(0);
  });
});

// ---- Accessibility (a11y) Validation ----

/** Overwrite the single page created by createValidProject. */
function writePage(root: string, content: string): void {
  writeFile(root, 'pages/01-section/01-lesson/page.svelte', content);
}

const has = (arr: string[], substr: string): boolean =>
  arr.some((s) => s.includes(substr));

describe('a11y rule 1.3 — Image alt-or-decorative', () => {
  it('errors when <Image> has no alt and is not decorative', () => {
    createValidProject(testRoot);
    writePage(testRoot, `<Image src="$assets/x.png" />`);
    const { errors } = validateCourse(testRoot);
    expect(has(errors, 'tessera/image-alt')).toBe(true);
  });

  it('passes when alt is present', () => {
    createValidProject(testRoot);
    writePage(testRoot, `<Image src="$assets/x.png" alt="A diagram" />`);
    const { errors } = validateCourse(testRoot);
    expect(has(errors, 'tessera/image-alt')).toBe(false);
  });

  it('passes when marked decorative', () => {
    createValidProject(testRoot);
    writePage(testRoot, `<Image src="$assets/x.png" decorative={true} />`);
    const { errors } = validateCourse(testRoot);
    expect(has(errors, 'tessera/image-alt')).toBe(false);
  });

  it('errors on empty alt with no decorative', () => {
    createValidProject(testRoot);
    writePage(testRoot, `<Image src="$assets/x.png" alt="" />`);
    const { errors } = validateCourse(testRoot);
    expect(has(errors, 'tessera/image-alt')).toBe(true);
  });

  it('warns when decorative but alt text is also supplied', () => {
    createValidProject(testRoot);
    writePage(testRoot, `<Image src="$assets/x.png" decorative alt="X" />`);
    const { errors, warnings } = validateCourse(testRoot);
    expect(has(errors, 'tessera/image-alt')).toBe(false);
    expect(has(warnings, 'tessera/image-alt')).toBe(true);
  });

  it('skips a non-static alt expression (no false positive)', () => {
    createValidProject(testRoot);
    writePage(testRoot, `<Image src="$assets/x.png" alt={someVar} />`);
    const { errors } = validateCourse(testRoot);
    expect(has(errors, 'tessera/image-alt')).toBe(false);
  });

  it('requires alt for a non-static decorative expression', () => {
    createValidProject(testRoot);
    writePage(testRoot, `<Image src="$assets/x.png" decorative={maybe} />`);
    const { errors } = validateCourse(testRoot);
    expect(has(errors, 'tessera/image-alt')).toBe(true);
  });
});

describe('a11y rule 1.4 — media title / captions / transcript', () => {
  it('errors when <Video> has no title', () => {
    createValidProject(testRoot);
    writePage(testRoot, `<Video src="https://youtu.be/abcdefghijk" />`);
    const { errors } = validateCourse(testRoot);
    expect(has(errors, 'tessera/media-title')).toBe(true);
  });

  it('errors when <Audio> has no title', () => {
    createValidProject(testRoot);
    writePage(testRoot, `<Audio src="$assets/a.mp3" transcript="…" />`);
    const { errors } = validateCourse(testRoot);
    expect(has(errors, 'tessera/media-title')).toBe(true);
  });

  it('warns when a YouTube embed has no transcript', () => {
    createValidProject(testRoot);
    writePage(
      testRoot,
      `<Video src="https://www.youtube.com/watch?v=abcdefghijk" title="T" />`,
    );
    const { warnings } = validateCourse(testRoot);
    expect(has(warnings, 'tessera/media-transcript')).toBe(true);
  });

  it('warns when a native video has neither tracks nor transcript', () => {
    createValidProject(testRoot);
    writePage(testRoot, `<Video src="$assets/clip.mp4" title="T" />`);
    const { warnings } = validateCourse(testRoot);
    expect(has(warnings, 'tessera/media-captions')).toBe(true);
  });

  it('does not warn on a native video that has tracks', () => {
    createValidProject(testRoot);
    writePage(
      testRoot,
      `<Video src="$assets/clip.mp4" title="T" tracks={[{ src: '$assets/c.vtt', kind: 'captions' }]} />`,
    );
    const { warnings } = validateCourse(testRoot);
    expect(has(warnings, 'tessera/media-captions')).toBe(false);
  });

  it('warns when <Audio> has no transcript', () => {
    createValidProject(testRoot);
    writePage(testRoot, `<Audio src="$assets/a.mp3" title="T" />`);
    const { warnings } = validateCourse(testRoot);
    expect(has(warnings, 'tessera/media-transcript')).toBe(true);
  });
});

describe('a11y — spread props suppress false positives', () => {
  it('does not error on <Image> whose props come via spread', () => {
    createValidProject(testRoot);
    writePage(testRoot, `<Image {...img} />`);
    const { errors } = validateCourse(testRoot);
    expect(has(errors, 'tessera/image-alt')).toBe(false);
  });

  it('does not error on <Video>/<Audio> title supplied via spread', () => {
    createValidProject(testRoot);
    writePage(testRoot, `<Video {...vid} />\n<Audio {...aud} />`);
    const { errors, warnings } = validateCourse(testRoot);
    expect(has(errors, 'tessera/media-title')).toBe(false);
    expect(has(warnings, 'tessera/media-captions')).toBe(false);
    expect(has(warnings, 'tessera/media-transcript')).toBe(false);
  });

  it('does not flag a question component missing required props via spread', () => {
    createValidProject(testRoot);
    writePage(testRoot, `<MultipleChoice {...q} />`);
    const { errors } = validateCourse(testRoot);
    expect(has(errors, 'missing required prop')).toBe(false);
  });

  it('still errors on an explicit missing alt alongside other props', () => {
    createValidProject(testRoot);
    writePage(testRoot, `<Image src="$assets/x.png" />`);
    const { errors } = validateCourse(testRoot);
    expect(has(errors, 'tessera/image-alt')).toBe(true);
  });

  it('still errors on a missing alt when another prop is shorthand', () => {
    createValidProject(testRoot);
    writePage(testRoot, `<Image {src} />`);
    const { errors } = validateCourse(testRoot);
    expect(has(errors, 'tessera/image-alt')).toBe(true);
  });
});

describe('AST reach — constructs the regex scanner used to skip', () => {
  it('validates a component carrying a directive (regex bailed on the colon)', () => {
    createValidProject(testRoot);
    writePage(
      testRoot,
      `<MultipleChoice class:highlight question="Q" options={['a', 'b']} />`,
    );
    const { errors } = validateCourse(testRoot);
    expect(has(errors, 'missing required prop "correct"')).toBe(true);
  });

  it('validates expression props on a multiline tag', () => {
    createValidProject(testRoot);
    writePage(
      testRoot,
      `<MultipleChoice\n  question="Q"\n  options={['a', 'b', 'c']}\n  correct={5}\n/>`,
    );
    const { errors } = validateCourse(testRoot);
    expect(has(errors, 'out of range for 3 options')).toBe(true);
  });

  it('finds a component nested inside a block', () => {
    createValidProject(testRoot);
    writePage(
      testRoot,
      `{#if show}<MultipleChoice question="Q" options={['a', 'b']} />{/if}`,
    );
    const { errors } = validateCourse(testRoot);
    expect(has(errors, 'missing required prop "correct"')).toBe(true);
  });

  it('does not validate a commented-out component', () => {
    createValidProject(testRoot);
    writePage(testRoot, `<!-- <MultipleChoice question="Q" /> -->`);
    const { errors } = validateCourse(testRoot);
    expect(has(errors, 'missing required prop')).toBe(false);
  });

  it('does not validate a commented-out <Image>', () => {
    createValidProject(testRoot);
    writePage(testRoot, `<!-- <Image src="$assets/x.png" /> -->`);
    const { errors } = validateCourse(testRoot);
    expect(has(errors, 'tessera/image-alt')).toBe(false);
  });

  it('does not validate a commented-out <Video>', () => {
    createValidProject(testRoot);
    writePage(
      testRoot,
      `<!-- <Video src="https://youtu.be/abcdefghijk" /> -->`,
    );
    const { errors } = validateCourse(testRoot);
    expect(has(errors, 'tessera/media-title')).toBe(false);
  });

  it('does not validate a commented-out <Audio>', () => {
    createValidProject(testRoot);
    writePage(testRoot, `<!-- <Audio src="$assets/a.mp3" /> -->`);
    const { errors, warnings } = validateCourse(testRoot);
    expect(has(errors, 'tessera/media-title')).toBe(false);
    expect(has(warnings, 'tessera/media-transcript')).toBe(false);
  });
});

describe('parse failures', () => {
  it.each([
    [
      'a non-data value',
      'export default { title: someVariable };',
      'the default export must be a static object literal (no variables, function calls, template literals, or computed values)',
    ],
    [
      'a variable default export',
      'const config = { title: "T" };\nexport default config;',
      'the default export must be a static object literal (no variables, function calls, template literals, or computed values)',
    ],
  ])('names a course.config.js with %s', (_case, source, message) => {
    createValidProject(testRoot);
    writeConfig(testRoot, source);
    expect(validateCourse(testRoot).errors).toContain(
      `course.config.js: ${message}`,
    );
  });

  it.each([
    ['an arrow function', '{ title: "T", onX: () => 1 }', []],
    ['a method', '{ title: "T", onX() {} }', []],
    ['a getter', '{ title: "T", get onX() { return 1; } }', []],
    ['a parenthesized arrow function', '{ title: "T", onX: (() => 1) }', []],
    ['a cast function', '{ title: "T", onX: (function () {}) as any }', []],
    ['a parenthesized default export', '({ title: "T", onX: () => 1 })', []],
    [
      'a function beside a variable',
      '{ title: t, onX() {} }',
      [
        'course.config.js: the default export must be a static object literal (no variables, function calls, template literals, or computed values)',
      ],
    ],
  ])('names a course.config.js with %s', (_case, literal, others: string[]) => {
    createValidProject(testRoot);
    writeConfig(testRoot, `const t = "T";\nexport default ${literal};`);
    const { errors } = validateCourse(testRoot);
    expect(errors).toEqual([
      expect.stringContaining('course.config.js: "onX" is a function'),
      ...others,
    ]);
  });

  it('names a parenthesized function inside an array', () => {
    createValidProject(testRoot);
    writeConfig(testRoot, 'export default { title: "T", onX: [(() => 1)] };');
    expect(validateCourse(testRoot).errors).toEqual([
      expect.stringContaining('course.config.js: "onX[0]" is a function'),
    ]);
  });

  it.each([
    [
      'course.config.js',
      'export default {\n  title: "T"\n  version: "1.0.0",\n};',
      'Unexpected token (3:2)',
    ],
    [
      'pages/01-section/_meta.js',
      'export default {\n  title: "S"\n  pages: ["page"],\n};',
      'Unexpected token (3:2)',
    ],
    [
      'course.runtime.js',
      'export const xapi = {\n  a: {}\n  b: {},\n};',
      'Unexpected token (3:2)',
    ],
    [
      'pages/01-section/01-lesson/page.svelte',
      '<script module>\n  export const pageConfig = {\n    title: "P"\n    weight: 1,\n  };\n</script>',
      'Unexpected token (4:4)',
    ],
    [
      'pages/01-section/01-lesson/page.svelte',
      '<h1>Title</h1>\n<div>\n  {#if true}\n</div>',
      '`</div>` attempted to close an element that was not open (4:0)',
    ],
    [
      'course.config.js',
      'export default {\r\n  title: "T", #\r\n};',
      "Unexpected character '\\r' (2:15)",
    ],
    [
      'pages/01-section/01-lesson/page.svelte',
      '<script module>\n  #\n</script>',
      "Unexpected character '\\n' (2:3)",
    ],
  ])('says where the syntax error in %s is', (file, source, message) => {
    createValidProject(testRoot);
    writeFile(testRoot, file, source);
    expect(validateCourse(testRoot).errors).toContain(
      `${file}: could not parse, ${message}`,
    );
  });

  it('does not cascade content errors on an unparseable page', () => {
    createValidProject(testRoot);
    writePage(testRoot, `<MultipleChoice question={ />`);
    const { errors } = validateCourse(testRoot);
    expect(has(errors, 'missing required prop')).toBe(false);
  });

  it('does not cascade "no graded quiz" when the only candidate page failed to parse', () => {
    createValidProject(testRoot);
    writeConfig(
      testRoot,
      `export default {
  title: "Test",
  navigation: { mode: "free" },
  completion: { mode: "quiz" },
  scoring: { passingScore: 70 },
  export: { standard: "web" },
};`,
    );
    writePage(testRoot, `<MultipleChoice question={ />`);
    const { errors } = validateCourse(testRoot);
    expect(has(errors, 'could not parse')).toBe(true);
    expect(
      has(errors, 'no pages declare quiz: { graded: true } or graded: true'),
    ).toBe(false);
  });
});

describe('pageConfig in a TypeScript module script', () => {
  it('reads a valid pageConfig even when surrounding module body has TS syntax', () => {
    createValidProject(testRoot);
    writePage(
      testRoot,
      `<script module lang="ts">
import type { PageConfig } from './types';
export const pageConfig: PageConfig = { title: 'T' };
</script>
<h1>page</h1>`,
    );
    const { errors } = validateCourse(testRoot);
    expect(has(errors, 'pageConfig must be a static object literal')).toBe(
      false,
    );
  });

  it('reads pageConfig wrapped in `as const`', () => {
    createValidProject(testRoot);
    writePage(
      testRoot,
      `<script module lang="ts">
export const pageConfig = { title: 'T' } as const;
</script>
<h1>page</h1>`,
    );
    const { errors } = validateCourse(testRoot);
    expect(has(errors, 'pageConfig must be a static object literal')).toBe(
      false,
    );
  });

  it('reads pageConfig wrapped in `satisfies T`', () => {
    createValidProject(testRoot);
    writePage(
      testRoot,
      `<script module lang="ts">
type PageConfig = { title: string };
export const pageConfig = { title: 'T' } satisfies PageConfig;
</script>
<h1>page</h1>`,
    );
    const { errors } = validateCourse(testRoot);
    expect(has(errors, 'pageConfig must be a static object literal')).toBe(
      false,
    );
  });
});

describe('bind: on a question component is treated as the prop being set', () => {
  it('does not report missing prop when the prop is bound', () => {
    createValidProject(testRoot);
    writePage(
      testRoot,
      `<script>let c = 0;</script>
<MultipleChoice question="Q" options={['a', 'b']} bind:correct={c} />`,
    );
    const { errors } = validateCourse(testRoot);
    expect(has(errors, 'missing required prop "correct"')).toBe(false);
  });
});

describe('a11y rule 1.5 — question option/answer labels', () => {
  it('warns on an empty option label', () => {
    createValidProject(testRoot);
    writePage(
      testRoot,
      `<MultipleChoice question="Q" options={['A', '']} correct={0} />`,
    );
    const { warnings } = validateCourse(testRoot);
    expect(has(warnings, 'tessera/question-label')).toBe(true);
  });

  it('warns on an empty FillInTheBlank answer next to a valid one', () => {
    createValidProject(testRoot);
    writePage(
      testRoot,
      `<FillInTheBlank question="Q" answers={['Paris', ' ']} />`,
    );
    const { warnings } = validateCourse(testRoot);
    expect(has(warnings, 'tessera/question-label')).toBe(true);
  });

  it('does not warn when all options are non-empty', () => {
    createValidProject(testRoot);
    writePage(
      testRoot,
      `<MultipleChoice question="Q" options={['A', 'B']} correct={0} />`,
    );
    const { warnings } = validateCourse(testRoot);
    expect(has(warnings, 'tessera/question-label')).toBe(false);
  });
});

describe('a11y rule 1.6 — heading order', () => {
  it('warns on a skipped heading level', () => {
    createValidProject(testRoot);
    writePage(testRoot, `<h1>Title</h1>\n<h3>Sub</h3>`);
    const { warnings } = validateCourse(testRoot);
    expect(has(warnings, 'tessera/heading-order')).toBe(true);
  });

  it('does not warn on a well-ordered hierarchy', () => {
    createValidProject(testRoot);
    writePage(testRoot, `<h1>Title</h1>\n<h2>Sub</h2>\n<h3>Sub-sub</h3>`);
    const { warnings } = validateCourse(testRoot);
    expect(has(warnings, 'tessera/heading-order')).toBe(false);
  });

  it('counts only heading elements in the markup', () => {
    createValidProject(testRoot);
    writePage(
      testRoot,
      `<script>const html = '<h4>not markup</h4>';</script>
<h1>Title</h1>
<!-- <h5>commented out</h5> -->
<p>{'<h6>text</h6>'}</p>
{@html '<!-- <h5>hidden</h5> --><h4-widget>x</h4-widget>'}
{@html '<p>x</p><!-- unclosed <h6>'}
{@html \`<style>h6 { color: red; }</style>\`}
{@html '<p>Text</p>'.replace('<h4>unused</h4>', '')}
{@html format('<h5>', x > 1 ? 'a' : 'b')}
{#if true}<h2>Sub</h2>{/if}
<style>h4 { color: red; }</style>`,
    );
    const { warnings } = validateCourse(testRoot);
    expect(has(warnings, 'tessera/heading-order')).toBe(false);
  });

  it('warns on a skipped level inside a block', () => {
    createValidProject(testRoot);
    writePage(testRoot, `<h1>Title</h1>\n{#if true}<h4>Deep</h4>{/if}`);
    const { warnings } = validateCourse(testRoot);
    expect(has(warnings, 'tessera/heading-order')).toBe(true);
  });

  it.each([
    `{@html '<h3>Title' + title + '</h3><h5>'}`,
    `{@html ok ? \`<h3>\${title}</h3>\` : (note ?? '<h5>')}`,
  ])('counts headings an {@html} tag writes out: %s', (tag) => {
    createValidProject(testRoot);
    writePage(testRoot, `<h2>Intro</h2>\n${tag}`);
    const { warnings } = validateCourse(testRoot);
    expect(has(warnings, 'tessera/heading-order')).toBe(true);
  });
});

describe('language tag', () => {
  const lookup = 'https://r12a.github.io/app-subtags/';

  it('errors when language is missing, even when a11y ignores tessera/lang', () => {
    createValidProject(testRoot);
    writeConfig(
      testRoot,
      `export default {
  title: "T",
  a11y: { ignore: ["tessera/lang"] },
  navigation: { mode: "free" },
  completion: { mode: "percentage", percentageThreshold: 100 },
  scoring: { passingScore: 70 },
  export: { standard: "web" },
};`,
    );
    const { errors } = validateCourse(testRoot);
    expect(has(errors, '"language" is required')).toBe(true);
    expect(has(errors, lookup)).toBe(true);
  });

  it.each(['english', 'en-x', 'und'])('errors on the tag %s', (language) => {
    createValidProject(testRoot);
    writeConfig(
      testRoot,
      `export default {
  title: "T",
  language: "${language}",
  navigation: { mode: "free" },
  completion: { mode: "percentage", percentageThreshold: 100 },
  scoring: { passingScore: 70 },
  export: { standard: "web" },
};`,
    );
    const { errors } = validateCourse(testRoot);
    expect(has(errors, 'is not a supported BCP-47 tag')).toBe(true);
    expect(has(errors, lookup)).toBe(true);
  });

  it.each(['en', 'zh-Hant-TW'])(
    'accepts the well-formed tag %s',
    (language) => {
      createValidProject(testRoot);
      writeConfig(
        testRoot,
        `export default {
  title: "T",
  language: "${language}",
  navigation: { mode: "free" },
  completion: { mode: "percentage", percentageThreshold: 100 },
  scoring: { passingScore: 70 },
  export: { standard: "web" },
};`,
      );
      const { errors, warnings } = validateCourse(testRoot);
      expect(has(errors, '"language"')).toBe(false);
      expect(has(warnings, '"language"')).toBe(false);
    },
  );
});

describe('a11y config block — level and ignore', () => {
  it('errors on an invalid a11y.level', () => {
    createValidProject(testRoot);
    writeConfig(
      testRoot,
      `export default {
  title: "T",
  language: "en",
  a11y: { level: "loud" },
  navigation: { mode: "free" },
  completion: { mode: "percentage", percentageThreshold: 100 },
  scoring: { passingScore: 70 },
  export: { standard: "web" },
};`,
    );
    const { errors } = validateCourse(testRoot);
    expect(has(errors, 'a11y.level')).toBe(true);
  });

  it('ignore suppresses a hard contract error by rule ID', () => {
    createValidProject(testRoot);
    writePage(testRoot, `<Image src="$assets/x.png" />`);
    writeConfig(
      testRoot,
      `export default {
  title: "T",
  language: "en",
  a11y: { ignore: ["tessera/image-alt"] },
  navigation: { mode: "free" },
  completion: { mode: "percentage", percentageThreshold: 100 },
  scoring: { passingScore: 70 },
  export: { standard: "web" },
};`,
    );
    const { errors } = validateCourse(testRoot);
    expect(has(errors, 'tessera/image-alt')).toBe(false);
  });

  it('leaves out the diagnostics a11y.ignore may cover when the config cannot be read', () => {
    createValidProject(testRoot);
    writePage(
      testRoot,
      `<h1>Title</h1><h3>Skipped</h3><Image src="$assets/x.png" />`,
    );
    writeConfig(testRoot, 'export default {');
    const { errors, warnings } = validateCourse(testRoot);
    expect(has(errors, 'course.config.js: could not parse')).toBe(true);
    expect(has(errors, 'tessera/image-alt')).toBe(false);
    expect(has(warnings, 'tessera/heading-order')).toBe(false);
  });

  it("level: 'error' promotes a promotable warning to an error", () => {
    createValidProject(testRoot);
    writePage(testRoot, `<h1>Title</h1><h3>Skipped</h3>`);
    writeConfig(
      testRoot,
      `export default {
  title: "T",
  language: "en",
  a11y: { level: "error" },
  navigation: { mode: "free" },
  completion: { mode: "percentage", percentageThreshold: 100 },
  scoring: { passingScore: 70 },
  export: { standard: "web" },
};`,
    );
    const { errors, warnings } = validateCourse(testRoot);
    expect(has(errors, 'tessera/heading-order')).toBe(true);
    expect(has(warnings, 'tessera/heading-order')).toBe(false);
  });
});

describe('resume policy validation', () => {
  it('accepts resume: "never" with no warning or error', () => {
    createValidProject(testRoot);
    writeConfig(
      testRoot,
      `export default {
  title: "Test",
  id: "urn:uuid:test-course",
  language: "en",
  navigation: { mode: "free" },
  completion: { mode: "percentage" },
  scoring: { passingScore: 70 },
  export: { standard: "web" },
  resume: "never",
};`,
    );
    const { errors, warnings } = validateCourse(testRoot);
    expect(errors).toHaveLength(0);
    expect(warnings).not.toContainEqual(
      expect.stringContaining('unknown field "resume"'),
    );
  });

  it('errors on an invalid resume value', () => {
    createValidProject(testRoot);
    writeConfig(
      testRoot,
      `export default {
  title: "Test",
  id: "urn:uuid:test-course",
  navigation: { mode: "free" },
  completion: { mode: "percentage" },
  scoring: { passingScore: 70 },
  export: { standard: "web" },
  resume: "sometimes",
};`,
    );
    const { errors } = validateCourse(testRoot);
    expect(errors).toContainEqual(
      expect.stringContaining('"resume" must be "auto" or "never"'),
    );
  });

  it('errors on an unknown chrome value', () => {
    createValidProject(testRoot);
    writeConfig(
      testRoot,
      `export default {
  title: "Test",
  id: "urn:uuid:test-course",
  navigation: { mode: "free" },
  completion: { mode: "percentage" },
  scoring: { passingScore: 70 },
  export: { standard: "web" },
  chrome: "cutsom",
};`,
    );
    const { errors } = validateCourse(testRoot);
    expect(errors).toContainEqual(
      'course.config.js: "chrome" must be "default" or "custom", got "cutsom"',
    );
  });

  it('prints a non-string value as JSON', () => {
    createValidProject(testRoot);
    writeConfig(
      testRoot,
      `export default {
  title: "Test",
  id: "urn:uuid:test-course",
  navigation: { mode: "free" },
  completion: { mode: "percentage" },
  scoring: { passingScore: 70 },
  export: { standard: "web" },
  resume: ["auto"],
};`,
    );
    const { errors } = validateCourse(testRoot);
    expect(errors).toContainEqual(
      'course.config.js: "resume" must be "auto" or "never", got ["auto"]',
    );
  });

  it('prints a nested NaN or Infinity as written', () => {
    createValidProject(testRoot);
    writeConfig(
      testRoot,
      `export default {
  title: "Test",
  id: "urn:uuid:test-course",
  navigation: { mode: "free" },
  completion: { mode: "percentage" },
  scoring: { passingScore: 70 },
  export: { standard: "web" },
  resume: [NaN, { n: -Infinity }],
};`,
    );
    const { errors } = validateCourse(testRoot);
    expect(errors).toContainEqual(
      'course.config.js: "resume" must be "auto" or "never", got [NaN,{n:-Infinity}]',
    );
  });
});

// ---- success block ----

describe('success block validation', () => {
  const withSuccess = (success: string, extra = '') =>
    writeConfig(
      testRoot,
      `export default {
  title: "Test",
  language: "en",
  navigation: { mode: "free" },
  completion: { mode: "manual"${extra} },
  success: ${success},
  export: { standard: "web" },
};`,
    );

  it('accepts a well-formed success block', () => {
    createValidProject(testRoot);
    withSuccess('{ from: "none" }');
    const { errors, warnings } = validateCourse(testRoot);
    expect(errors).toHaveLength(0);
    expect(warnings).not.toContainEqual(
      expect.stringContaining('unknown field "success"'),
    );
  });

  it('errors on an unknown success.from', () => {
    createValidProject(testRoot);
    withSuccess('{ from: "vibes" }');
    const { errors } = validateCourse(testRoot);
    expect(errors).toContainEqual(
      expect.stringContaining(
        '"success.from" must be "quiz", "fixed", or "none", got "vibes"',
      ),
    );
  });

  it('errors on success.from "fixed" without a status', () => {
    createValidProject(testRoot);
    withSuccess('{ from: "fixed" }');
    const { errors } = validateCourse(testRoot);
    expect(errors).toContainEqual(
      expect.stringContaining('"success.status" must be "passed" or "failed"'),
    );
  });

  it('warns that success.status is ignored unless success.from is "fixed"', () => {
    createValidProject(testRoot);
    withSuccess('{ from: "quiz", status: "passed" }');
    const { errors, warnings } = validateCourse(testRoot);
    expect(errors).toHaveLength(0);
    expect(warnings).toContainEqual(
      expect.stringContaining(
        '"success.status" is ignored unless success.from is "fixed"',
      ),
    );
  });

  it('warns that success outranks requireSuccessStatus when both are set', () => {
    createValidProject(testRoot);
    withSuccess('{ from: "none" }', ', requireSuccessStatus: "passed"');
    const { warnings } = validateCourse(testRoot);
    expect(warnings).toContainEqual(
      expect.stringContaining(
        '"completion.requireSuccessStatus" is ignored when "success" is set',
      ),
    );
  });

  it('checks the requireSuccessStatus value even when success outranks it', () => {
    createValidProject(testRoot);
    withSuccess('{ from: "none" }', ', requireSuccessStatus: "maybe"');
    const { errors } = validateCourse(testRoot);
    expect(errors).toContainEqual(
      expect.stringContaining(
        '"completion.requireSuccessStatus" must be "passed" or "failed"',
      ),
    );
  });

  it('does not repeat the quiz-mode graded-pages error as a warning', () => {
    createValidProject(testRoot);
    writeConfig(
      testRoot,
      `export default {
  title: "Test",
  navigation: { mode: "free" },
  completion: { mode: "quiz" },
  success: { from: "quiz" },
  scoring: { passingScore: 70 },
  export: { standard: "web" },
};`,
    );
    const { errors, warnings } = validateCourse(testRoot);
    expect(errors).toContainEqual(
      expect.stringContaining('completion.mode is "quiz" but no pages declare'),
    );
    expect(warnings).not.toContainEqual(
      expect.stringContaining('success.from is "quiz" but no pages declare'),
    );
  });

  it('warns on a quiz verdict with no graded pages', () => {
    createValidProject(testRoot);
    withSuccess('{ from: "quiz" }');
    const { warnings } = validateCourse(testRoot);
    expect(warnings).toContainEqual(
      expect.stringContaining('success.from is "quiz" but no pages declare'),
    );
  });

  it('keeps the passingScore nudge under quiz mode with a non-quiz verdict', () => {
    createValidProject(testRoot);
    writeConfig(
      testRoot,
      `export default {
  title: "Test",
  navigation: { mode: "free" },
  completion: { mode: "quiz" },
  success: { from: "none" },
  export: { standard: "web" },
};`,
    );
    writeFile(
      testRoot,
      'pages/01-section/01-lesson/page.svelte',
      `<script module>
export const pageConfig = { title: "Quiz", quiz: { graded: true } };
</script>
<h1>Quiz</h1>`,
    );
    const { warnings } = validateCourse(testRoot);
    expect(warnings).toContainEqual(
      expect.stringContaining(
        'completion.mode is "quiz" but scoring.passingScore is not set',
      ),
    );
  });

  it('leaves requireSuccessStatus in charge when success is malformed', () => {
    createValidProject(testRoot);
    withSuccess('null', ', requireSuccessStatus: "passed"');
    const { errors, warnings } = validateCourse(testRoot);
    expect(errors).toContainEqual(
      expect.stringContaining('"success" must be an object'),
    );
    expect(warnings).not.toContainEqual(
      expect.stringContaining(
        '"completion.requireSuccessStatus" is ignored when "success" is set',
      ),
    );
  });

  it('reports a null success block on a course with graded pages', () => {
    createValidProject(testRoot);
    withSuccess('null');
    writeGradedPage(testRoot, 'quiz');
    expect(validateCourse(testRoot).errors).toContainEqual(
      expect.stringContaining('"success" must be an object'),
    );
  });

  it('gives one reason requireSuccessStatus is ignored, not two', () => {
    createValidProject(testRoot);
    writeConfig(
      testRoot,
      `export default {
  title: "Test",
  navigation: { mode: "free" },
  completion: { mode: "quiz", requireSuccessStatus: "passed" },
  success: { from: "fixed", status: "passed" },
  scoring: { passingScore: 70 },
  export: { standard: "web" },
};`,
    );
    writeFile(
      testRoot,
      'pages/01-section/01-lesson/page.svelte',
      `<script module>
export const pageConfig = { title: "Quiz", quiz: { graded: true } };
</script>
<h1>Quiz</h1>`,
    );
    const { warnings } = validateCourse(testRoot);
    expect(
      warnings.filter((w) => w.includes('completion.requireSuccessStatus')),
    ).toEqual([
      expect.stringContaining('"success" is set, which takes precedence'),
    ]);
  });

  it('nudges for an unset passingScore that an implied quiz verdict judges', () => {
    createValidProject(testRoot);
    writeConfig(
      testRoot,
      `export default {
  title: "Test",
  navigation: { mode: "free" },
  completion: { mode: "percentage", percentageThreshold: 100 },
  export: { standard: "web" },
};`,
    );
    writeFile(
      testRoot,
      'pages/01-section/01-lesson/page.svelte',
      `<script module>
export const pageConfig = { title: "Quiz", quiz: { graded: true } };
</script>
<h1>Quiz</h1>`,
    );
    const { warnings } = validateCourse(testRoot);
    expect(warnings).toContainEqual(
      expect.stringContaining('scoring.passingScore is not set'),
    );
  });

  it('stays quiet about passingScore when nothing is graded to judge', () => {
    createValidProject(testRoot);
    writeConfig(
      testRoot,
      `export default {
  title: "Test",
  language: "en",
  navigation: { mode: "free" },
  completion: { mode: "percentage", percentageThreshold: 100 },
  export: { standard: "web" },
};`,
    );
    const { errors, warnings } = validateCourse(testRoot);
    expect(errors).toHaveLength(0);
    expect(warnings).not.toContainEqual(
      expect.stringContaining('scoring.passingScore'),
    );
  });

  it('drops the "graded under manual" warning when the quiz judges', () => {
    createValidProject(testRoot);
    withSuccess('{ from: "quiz" }');
    writeFile(
      testRoot,
      'pages/01-section/01-lesson/page.svelte',
      `<script module>
export const pageConfig = { title: "Quiz", quiz: { graded: true } };
</script>
<h1>Quiz</h1>`,
    );
    const { warnings } = validateCourse(testRoot);
    expect(warnings).not.toContainEqual(
      expect.stringContaining('is graded under completion.mode: "manual"'),
    );
  });
});
