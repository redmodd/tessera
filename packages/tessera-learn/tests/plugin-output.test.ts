import {
  describe,
  it,
  expect,
  beforeEach,
  afterEach,
  onTestFinished,
  vi,
} from 'vitest';
import {
  mkdirSync,
  writeFileSync,
  readFileSync,
  rmSync,
  existsSync,
  readdirSync,
  realpathSync,
  symlinkSync,
} from 'node:fs';
import { dirname, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import {
  createLogger,
  createServer,
  normalizePath,
  resolveConfig,
  type Plugin,
} from 'vite';
import { tesseraPlugin } from '../src/plugin/index.js';
import {
  buildInlineConfig,
  resolveTesseraConfig,
} from '../src/plugin/inline-config.js';
import * as validationModule from '../src/plugin/validation.js';
import { loadModule, resolvedPlugins, type Command } from './helpers/plugin.js';
import { tempDir, titledPage, writeLessonPage } from './helpers.js';

// svelte() keeps its options in a closure, so the wrapper records them to reach onwarn.
const svelteOptions = vi.hoisted(() => ({ onwarn: undefined as any }));

vi.mock('@sveltejs/vite-plugin-svelte', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@sveltejs/vite-plugin-svelte')>();
  return {
    ...actual,
    svelte(options: Parameters<typeof actual.svelte>[0]) {
      svelteOptions.onwarn = options?.onwarn;
      return actual.svelte(options);
    },
  };
});

let projectRoot: string;

beforeEach(() => {
  projectRoot = tempDir();
  mkdirSync(resolve(projectRoot, 'pages'));
});

function findPlugin(name: string, command: Command = 'build'): Plugin {
  return resolvedPlugins(projectRoot, command)(name);
}

function buildStart(plugin: Plugin): void {
  (plugin.buildStart as any).handler.call(plugin);
}

function buildEnd(plugin: Plugin): void {
  (plugin.buildEnd as any).call(plugin);
}

function validatedBuild(): (name: string) => Plugin {
  writeLessonPage(projectRoot);
  const get = resolvedPlugins(projectRoot, 'build');
  const validation = get('tessera:validation');
  buildStart(validation);
  return get;
}

function writeConfigSource(source: string) {
  writeFileSync(resolve(projectRoot, 'course.config.js'), source, 'utf-8');
}

function writeConfig(standard: string) {
  writeConfigSource(
    `export default { title: "Café 中文 🎓", language: "en", export: { standard: "${standard}" } };`,
  );
}

async function importCode(code: string) {
  const url = `data:text/javascript,${encodeURIComponent(code)}`;
  return (await import(/* @vite-ignore */ url)).default;
}

describe('manifest virtual module', () => {
  function writePage(source: string) {
    writeFileSync(
      resolve(projectRoot, 'pages', '01-section', '01-lesson', 'page.svelte'),
      source,
    );
  }

  const quizPage = (fields: string) =>
    `<script module>\n  export const pageConfig = { title: 'Quiz', ${fields} };\n</script>`;

  const loadManifest = () =>
    importCode(loadModule(findPlugin('tessera:manifest')));

  beforeEach(() => writeLessonPage(projectRoot));

  it('reaches the browser unchanged by the dev transforms', async () => {
    const title = `Café 中文 🎓 import('./missing.svelte') import.meta.env.DEV import.meta.glob('./*.svelte') new URL('./missing.png', import.meta.url)`;
    writeConfig('web');
    writePage(titledPage('', title));

    const server = await createServer({
      ...buildInlineConfig(projectRoot, projectRoot),
      logLevel: 'silent',
    });
    onTestFinished(() => server.close());
    const { code } = (await server.environments.client.transformRequest(
      'virtual:tessera-manifest',
    ))!;

    expect((await importCode(code)).pages[0].title).toBe(title);
  });

  it('reads the config of a page that starts with a byte order mark', async () => {
    writePage(`\uFEFF${titledPage('', 'Saved as UTF-8 with BOM')}`);
    const manifest = await loadManifest();
    expect(manifest.pages[0].title).toBe('Saved as UTF-8 with BOM');
  });

  it('keeps a quiz pool named __proto__', async () => {
    writePage(quizPage(`quiz: { draw: { '__proto__': 2, easy: 1 } }`));
    const manifest = await loadManifest();
    expect(Object.entries(manifest.pages[0].quiz.draw)).toEqual([
      ['__proto__', 2],
      ['easy', 1],
    ]);
  });

  it('leaves out an infinite weight and attempt limit', async () => {
    writePage(
      quizPage(
        'weight: Infinity, quiz: { graded: true, maxAttempts: Infinity }',
      ),
    );
    const [page] = (await loadManifest()).pages;
    expect(page).not.toHaveProperty('weight');
    expect(page.quiz).toEqual({ graded: true });
  });
});

describe('generated index.html Content-Security-Policy', () => {
  function buildHtml(standard: string): string {
    writeConfig(standard);
    return renderIndexHtml();
  }

  function buildHtmlFromConfig(body: string): string {
    writeConfigSource(`export default ${body};`);
    return renderIndexHtml();
  }

  function renderIndexHtml(): string {
    const plugin = validatedBuild()('tessera:index-html');
    buildStart(plugin);
    return readFileSync(resolve(projectRoot, 'index.html'), 'utf-8');
  }

  it('emits a CSP meta for web export', () => {
    const html = buildHtml('web');
    expect(html).toContain('http-equiv="Content-Security-Policy"');
    expect(html).toContain("object-src 'none'");
    expect(html).toContain("base-uri 'self'");
  });

  it('allows blob: frames and blob: workers, but not data: frames', () => {
    const html = buildHtml('web');
    expect(html).toContain("frame-src 'self' blob: https:");
    expect(html).toContain("worker-src 'self' blob:");
  });

  it('refuses to read the config before validation runs', () => {
    writeConfig('web');
    const plugin = findPlugin('tessera:index-html');
    expect(() => buildStart(plugin)).toThrow(
      'course.config.js has no validated snapshot',
    );
  });

  it('refuses to read the config after a rebuild fails validation', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    writeConfig('web');
    const get = validatedBuild();
    const validation = get('tessera:validation');
    const plugin = get('tessera:index-html');
    writeConfigSource('export default {');
    expect(() => buildStart(validation)).toThrow('Tessera validation failed');
    expect(() => buildStart(plugin)).toThrow(
      'course.config.js has no validated snapshot',
    );
  });

  it('omits the CSP meta for LMS packages (would break iframe bridges)', () => {
    for (const standard of ['scorm12', 'scorm2004', 'cmi5', 'xapi']) {
      const html = buildHtml(standard);
      expect(html).not.toContain('Content-Security-Policy');
    }
  });

  it('appends export.csp overrides onto the baseline directive', () => {
    const html = buildHtmlFromConfig(
      `{ title: "T", language: "en", export: { standard: "web", csp: { "font-src": ["https://fonts.gstatic.com"] } } }`,
    );
    expect(html).toContain("font-src 'self' data: https://fonts.gstatic.com");
  });

  it('drops the CSP meta when export.csp is false', () => {
    const html = buildHtmlFromConfig(
      `{ title: "T", language: "en", export: { standard: "web", csp: false } }`,
    );
    expect(html).not.toContain('Content-Security-Policy');
  });

  it('ignores a malformed export.csp and keeps the baseline', () => {
    const html = buildHtmlFromConfig(
      `{ title: "T", language: "en", export: { standard: "web", csp: { "font-src": "https://x" } } }`,
    );
    expect(html).toContain('http-equiv="Content-Security-Policy"');
    expect(html).toContain("object-src 'none'");
    expect(html).toContain("font-src 'self' data:");
    expect(html).not.toContain('https://x');
  });

  it('omits the CSP meta from the dev server (would block Vite HMR)', async () => {
    writeConfig('web');
    const plugin = findPlugin('tessera:index-html', 'serve');
    let handler: any;
    const server = {
      middlewares: {
        use(h: any) {
          handler = h;
        },
      },
      async transformIndexHtml(_url: string, html: string) {
        return html;
      },
    };
    (plugin.configureServer as any).call(plugin, server)();

    const body = await new Promise<string>((done) => {
      handler(
        { url: '/' },
        { setHeader() {}, statusCode: 0, end: (b: string) => done(b) },
        () => {},
      );
    });
    expect(body).not.toContain('Content-Security-Policy');
  });
});

describe('export packaging gate', () => {
  function buildPlugins() {
    const get = validatedBuild();
    const entry = get('tessera:index-html');
    const exporter = get('tessera:export');
    const validation = get('tessera:validation');
    buildStart(entry);
    loadModule(get('tessera:manifest'));
    return { entry, exporter, validation, get };
  }

  function seedStaleDist() {
    mkdirSync(resolve(projectRoot, 'dist', 'tessera'), { recursive: true });
    writeFileSync(resolve(projectRoot, 'dist', 'index.html'), '<html></html>');
    writeFileSync(resolve(projectRoot, 'dist', 'tincan.xml'), '<tincan/>');
    mkdirSync(resolve(projectRoot, 'assets'), { recursive: true });
    writeFileSync(resolve(projectRoot, 'assets', 'logo.txt'), 'logo');
  }

  function writeBundle(exporter: Plugin) {
    (exporter.writeBundle as any).call(
      exporter,
      { dir: resolve(projectRoot, 'dist') },
      { 'index.html': {} },
    );
  }

  it('skips packaging and the asset copy when the build failed', async () => {
    writeConfig('scorm12');
    seedStaleDist();

    const { entry, exporter } = buildPlugins();
    (entry.closeBundle as any).call(entry);
    await (exporter.closeBundle as any).call(exporter);

    expect(existsSync(resolve(projectRoot, 'dist', 'imsmanifest.xml'))).toBe(
      false,
    );
    expect(existsSync(resolve(projectRoot, 'dist', 'assets', 'logo.txt'))).toBe(
      false,
    );
    expect(readdirSync(projectRoot).filter((f) => f.endsWith('.zip'))).toEqual(
      [],
    );
  });

  it('packages when the bundle was written', async () => {
    writeConfig('scorm12');
    seedStaleDist();

    const { entry, exporter } = buildPlugins();
    writeBundle(exporter);
    (entry.closeBundle as any).call(entry);
    await (exporter.closeBundle as any).call(exporter);

    expect(existsSync(resolve(projectRoot, 'dist', 'imsmanifest.xml'))).toBe(
      true,
    );
    expect(existsSync(resolve(projectRoot, 'dist', 'assets', 'logo.txt'))).toBe(
      true,
    );
    expect(
      readdirSync(projectRoot).filter((f) => f.endsWith('.zip')),
    ).toHaveLength(1);
  });

  async function exportCmi5(
    config: string,
    pageConfig?: string,
  ): Promise<string> {
    writeConfigSource(`export default ${config};`);
    if (pageConfig) {
      mkdirSync(resolve(projectRoot, 'pages', '01-quiz'), { recursive: true });
      writeFileSync(
        resolve(projectRoot, 'pages', '01-quiz', '_meta.js'),
        'export default { title: "Quiz" };',
      );
      writeFileSync(
        resolve(projectRoot, 'pages', '01-quiz', 'check.svelte'),
        `<script module>\nexport const pageConfig = ${pageConfig}\n</script>\n<h1>Check</h1>`,
        'utf-8',
      );
    }
    seedStaleDist();

    const { entry, exporter } = buildPlugins();
    writeBundle(exporter);
    (entry.closeBundle as any).call(entry);
    await (exporter.closeBundle as any).call(exporter);

    return readFileSync(resolve(projectRoot, 'dist', 'cmi5.xml'), 'utf-8');
  }

  it('packages a manual-mode cmi5 course with no masteryScore', async () => {
    const xml = await exportCmi5(
      '{ title: "Course", language: "en", completion: { mode: "manual" }, export: { standard: "cmi5" } }',
    );
    expect(xml).not.toContain('masteryScore');
    expect(xml).toContain('moveOn="Completed"');
  });

  const quizVerdictConfig =
    '{ title: "Course", language: "en", success: { from: "quiz" }, scoring: { passingScore: 70 }, export: { standard: "cmi5" } }';

  it('asks for a Passed when a graded page is required', async () => {
    const xml = await exportCmi5(
      quizVerdictConfig,
      '{ title: "Check", quiz: { graded: true } }',
    );
    expect(xml).toContain('moveOn="CompletedAndPassed"');
  });

  it('satisfies on Completed when every graded page is optional', async () => {
    const xml = await exportCmi5(
      quizVerdictConfig,
      '{ title: "Check", required: false, quiz: { graded: true } }',
    );
    expect(xml).toContain('moveOn="Completed"');
  });

  function undefinedImportLog(id: string) {
    return {
      code: 'IMPORT_IS_UNDEFINED',
      id,
      message: 'Import `notReal` will always be undefined',
    };
  }

  const throwingCtx = {
    error(log: { message: string }) {
      throw new Error(log.message);
    },
  };

  it('fails the build, removes the written bundle, and skips packaging on an undefined import in course code', async () => {
    writeConfig('scorm12');
    seedStaleDist();

    const { entry, exporter } = buildPlugins();
    writeBundle(exporter);
    expect(() =>
      (exporter.onLog as any).call(
        throwingCtx,
        'warn',
        undefinedImportLog(resolve(projectRoot, 'pages', 'welcome.svelte')),
      ),
    ).toThrow(/notReal/);
    (entry.closeBundle as any).call(entry);
    await (exporter.closeBundle as any).call(exporter);

    expect(existsSync(resolve(projectRoot, 'dist', 'index.html'))).toBe(false);
    expect(existsSync(resolve(projectRoot, 'dist', 'imsmanifest.xml'))).toBe(
      false,
    );
    expect(readdirSync(projectRoot).filter((f) => f.endsWith('.zip'))).toEqual(
      [],
    );
  });

  it('fails the build on an undefined import when a parent folder name contains node_modules', () => {
    projectRoot = resolve(projectRoot, 'node_modules-demo', 'course');
    mkdirSync(resolve(projectRoot, 'pages'), { recursive: true });
    writeConfig('scorm12');

    const { exporter } = buildPlugins();
    expect(() =>
      (exporter.onLog as any).call(
        throwingCtx,
        'warn',
        undefinedImportLog(resolve(projectRoot, 'pages', 'welcome.svelte')),
      ),
    ).toThrow(/notReal/);
  });

  it('lets an undefined import inside node_modules through as a warning', async () => {
    writeConfig('scorm12');
    seedStaleDist();

    const { entry, exporter } = buildPlugins();
    writeBundle(exporter);
    expect(() =>
      (exporter.onLog as any).call(
        throwingCtx,
        'warn',
        undefinedImportLog(
          resolve(projectRoot, 'node_modules', 'lib', 'index.js'),
        ),
      ),
    ).not.toThrow();
    (entry.closeBundle as any).call(entry);
    await (exporter.closeBundle as any).call(exporter);

    expect(existsSync(resolve(projectRoot, 'dist', 'index.html'))).toBe(true);
    expect(existsSync(resolve(projectRoot, 'dist', 'imsmanifest.xml'))).toBe(
      true,
    );
  });

  const editedConfig =
    'export default { title: "Edited", language: "en", export: "scorm12", xapi: { endpoint: "https://lrs.example/xapi/" } };';

  it('builds and packages the validated config when course.config.js changes mid-build', async () => {
    writeConfigSource(
      'export default { title: "Validated", language: "en", export: { standard: "scorm12" } };',
    );
    seedStaleDist();
    const { entry, exporter, validation, get } = buildPlugins();
    writeConfigSource(editedConfig);
    const load = (name: string) => loadModule(get(name));
    expect(load('tessera:adapter')).toContain(
      'tessera-learn/runtime/adapters/scorm12.js',
    );
    expect(load('tessera:config')).toContain('"title":"Validated"');
    expect(load('tessera:config')).toContain('"standard":"scorm12"');
    expect(load('tessera:xapi-setup')).toContain('return null');
    buildEnd(validation);
    writeBundle(exporter);
    (entry.closeBundle as any).call(entry);
    await (exporter.closeBundle as any).call(exporter);

    expect(existsSync(resolve(projectRoot, 'dist', 'imsmanifest.xml'))).toBe(
      true,
    );
    expect(
      readdirSync(projectRoot).filter((f) => f.endsWith('.zip')),
    ).toHaveLength(1);
  });

  it('gates compiler a11y warnings at the validated a11y.level when course.config.js changes mid-build', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    writeConfigSource(
      'export default { title: "Validated", language: "en", a11y: { level: "error" } };',
    );
    const { get } = buildPlugins();
    writeConfigSource(editedConfig);
    svelteOptions.onwarn({
      code: 'a11y_missing_attribute',
      filename: resolve(projectRoot, 'pages', 'welcome.svelte'),
      message: '`<img>` element should have an alt attribute',
    });
    const gate = get('tessera:a11y-compiler');
    expect(() => buildEnd(gate)).toThrow(
      "1 a11y issue(s) with a11y.level: 'error'",
    );
  });

  it('leaves the compiler a11y warnings a11y.ignore names out of the gate', () => {
    writeConfigSource(
      'export default { title: "Course", language: "en", a11y: { level: "error", ignore: ["a11y_missing_attribute"] } };',
    );
    const { get } = buildPlugins();
    svelteOptions.onwarn({
      code: 'a11y_missing_attribute',
      filename: resolve(projectRoot, 'pages', 'welcome.svelte'),
      message: '`<img>` element should have an alt attribute',
    });
    expect(() => buildEnd(get('tessera:a11y-compiler'))).not.toThrow();
  });

  it('leaves the gate closed when a rebuild fails before buildStart', async () => {
    writeConfig('scorm12');
    seedStaleDist();

    const { entry, exporter, validation } = buildPlugins();
    writeBundle(exporter);
    (entry.closeBundle as any).call(entry);
    await (exporter.closeBundle as any).call(exporter);
    rmSync(resolve(projectRoot, 'dist', 'imsmanifest.xml'));
    for (const zip of readdirSync(projectRoot).filter((f) =>
      f.endsWith('.zip'),
    )) {
      rmSync(resolve(projectRoot, zip));
    }

    writeConfigSource(
      'export default { title: "Course", language: "en", export: { standard: "scorm12" }, resume: "sometimes" };',
    );
    expect(() => buildStart(validation)).toThrow();

    for (let i = 0; i < 2; i++) {
      (entry.closeBundle as any).call(entry);
      await (exporter.closeBundle as any).call(exporter);
    }

    expect(existsSync(resolve(projectRoot, 'dist', 'imsmanifest.xml'))).toBe(
      false,
    );
    expect(readdirSync(projectRoot).filter((f) => f.endsWith('.zip'))).toEqual(
      [],
    );
  });
});

describe('sources changed after validation', () => {
  const page = 'pages/01-section/01-lesson/page.svelte';

  function validatedPlugin(): Plugin {
    writeConfig('web');
    return validatedBuild()('tessera:validation');
  }

  it('lets a build through when no source changed', () => {
    expect(() => buildEnd(validatedPlugin())).not.toThrow();
  });

  it.each<[string, string, (path: string) => void]>([
    ['an edited page', page, (path) => writeFileSync(path, '<h1>Edited</h1>')],
    [
      'an added page',
      'pages/01-section/01-lesson/extra.svelte',
      (path) => writeFileSync(path, '<h1>Extra</h1>'),
    ],
    [
      'an edited _meta.js',
      'pages/01-section/_meta.js',
      (path) => writeFileSync(path, 'export default { title: "Renamed" };'),
    ],
    [
      'an added layout.svelte',
      'layout.svelte',
      (path) => writeFileSync(path, '<main></main>'),
    ],
    [
      'an added course.runtime.js',
      'course.runtime.js',
      (path) => writeFileSync(path, 'export const xapi = {};'),
    ],
    [
      'a page added outside the section/lesson structure',
      'pages/stray.svelte',
      (path) => writeFileSync(path, '<h1>Stray</h1>'),
    ],
  ])('fails the build on %s', (_change, file, change) => {
    const validation = validatedPlugin();
    change(resolve(projectRoot, file));
    expect(() => buildEnd(validation)).toThrow(
      `1 file(s) changed during the build, after validation: ${file}.`,
    );
  });

  it('fails the build on a deleted page', () => {
    const validation = validatedPlugin();
    rmSync(resolve(projectRoot, page));
    expect(() => buildEnd(validation)).toThrow(page);
  });

  it('lets a build through when a folder with no pages is added', () => {
    const validation = validatedPlugin();
    mkdirSync(resolve(projectRoot, 'pages/02-empty'));
    mkdirSync(resolve(projectRoot, 'pages/01-section/02-new'));
    writeFileSync(
      resolve(projectRoot, 'pages/01-section/02-new/_meta.js'),
      'export default { title: "New" };',
    );
    expect(() => buildEnd(validation)).not.toThrow();
  });

  it('names every file that changed', () => {
    const validation = validatedPlugin();
    writeFileSync(resolve(projectRoot, page), '<h1>Edited</h1>');
    writeFileSync(resolve(projectRoot, 'quiz.svelte'), '<main></main>');
    expect(() => buildEnd(validation)).toThrow(
      `2 file(s) changed during the build, after validation: ${page}, quiz.svelte. Run the build again. If it fails every time, a plugin is saving a source after validation`,
    );
  });

  it('compares nothing when a rebuild fails validation', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const validation = validatedPlugin();
    writeFileSync(
      resolve(projectRoot, page),
      '<script module>\nexport const pageConfig = { title: someTitle };\n</script>',
    );
    expect(() => buildStart(validation)).toThrow('Tessera validation failed');
    expect(() => buildEnd(validation)).not.toThrow();
  });
});

describe('xapi setup virtual module', () => {
  function loadSetup(body: string): string {
    writeConfigSource(`export default ${body};`);
    return loadModule(validatedBuild()('tessera:xapi-setup'));
  }

  const real = `export { buildXAPIClient }`;

  it('stubs the client when the only xapi entry is an inert lms endpoint', () => {
    for (const standard of ['scorm12', 'scorm2004', 'web']) {
      expect(
        loadSetup(
          `{ title: "T", language: "en", export: { standard: "${standard}" }, xapi: { endpoint: "lms" } }`,
        ),
      ).not.toContain(real);
    }
  });

  it('wires the client for an explicit endpoint alongside an inert lms entry', () => {
    expect(
      loadSetup(
        `{ title: "T", language: "en", export: { standard: "scorm12" }, xapi: [{ endpoint: "lms" }, { id: "lrs", endpoint: "https://lrs.example/xapi/", auth: "eDp5", actor: { mbox: "mailto:a@b.c" }, activityId: "https://example.com/course" }] }`,
      ),
    ).toContain(real);
  });

  it('wires the client for endpoint: "lms" under cmi5 and xapi', () => {
    for (const standard of ['cmi5', 'xapi']) {
      expect(
        loadSetup(
          `{ title: "T", language: "en", export: { standard: "${standard}" }, xapi: { endpoint: "lms" } }`,
        ),
      ).toContain(real);
    }
  });
});

describe('dev terminal clearing', () => {
  async function resolvedClearScreen(clearScreen?: boolean) {
    const config = await resolveConfig(
      {
        root: projectRoot,
        configFile: false,
        clearScreen,
        plugins: [tesseraPlugin()],
      },
      'serve',
    );
    return config.clearScreen;
  }

  it('keeps Vite from clearing diagnostics off the terminal', async () => {
    expect(await resolvedClearScreen()).toBe(false);
  });

  it('leaves clearing on for a config that asks for it', async () => {
    expect(await resolvedClearScreen(true)).toBe(true);
  });
});

describe('dev dependency scan', () => {
  const PAGE = 'pages/01-section/01-lesson/page.svelte';

  function installPackages(root: string, ...names: string[]) {
    for (const name of names) {
      const packageDir = resolve(root, 'node_modules', name);
      mkdirSync(packageDir, { recursive: true });
      writeFileSync(
        resolve(packageDir, 'package.json'),
        JSON.stringify({ name, version: '1.0.0', main: 'index.js' }),
      );
      writeFileSync(resolve(packageDir, 'index.js'), 'export default 1;');
    }
  }

  function writeSource(file: string, source: string) {
    const path = resolve(projectRoot, file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, source);
  }

  async function startDev(root: string, workspaceRoot: string) {
    const errors: string[] = [];
    const server = await createServer({
      ...(await resolveTesseraConfig(root, workspaceRoot, {
        command: 'serve',
        mode: 'development',
      })),
      customLogger: {
        ...createLogger('silent'),
        error: (message) => errors.push(message),
      },
      server: { port: 0 },
    });
    onTestFinished(() => server.close());
    await server.listen();
    const depsOptimizer = server.environments.client.depsOptimizer!;
    await depsOptimizer.scanProcessing;
    const { discovered, optimized } = depsOptimizer.metadata;
    const found = Object.keys({ ...discovered, ...optimized });
    return { server, depsOptimizer, errors, found };
  }

  beforeEach(() => {
    writeConfig('web');
    writeLessonPage(projectRoot);
  });

  it('finds the packages a course imports when the server starts', async () => {
    const importers = {
      'from-page': PAGE,
      'from-layout': 'layout.svelte',
      'from-quiz': 'quiz.svelte',
      'from-runtime': 'course.runtime.js',
    };
    installPackages(projectRoot, ...Object.keys(importers));
    for (const [name, file] of Object.entries(importers)) {
      const script = `import '${name}';`;
      writeSource(
        file,
        file.endsWith('.svelte')
          ? titledPage(`<script>${script}</script>`)
          : script,
      );
    }

    const { found } = await startDev(projectRoot, projectRoot);

    expect(found).toEqual(expect.arrayContaining(Object.keys(importers)));
  });

  it('finds every form of import a component can hold', async () => {
    const names = [
      'in-module',
      'in-instance',
      'dynamic',
      'in-markup',
      'unused-in-ts',
      'through-component',
      'through-glob',
    ];
    installPackages(projectRoot, ...names);
    writeSource(
      PAGE,
      `<script module lang="ts">
  import value from 'in-module';
  export const pageConfig = { title: 'Page' };
</script>
<script lang="ts">
  import type { Absent } from 'absent-type';
  import { type Other } from 'absent-type';
  import other from 'in-instance';
  import Unused from 'unused-in-ts';
  import Part, { label } from '../../../components/Part.svelte';
  const parts = import.meta.glob<Absent>('../../../components/glob/*.svelte');
  const load = () => import('dynamic');
</script>
{#await import('in-markup')}{label}{/await}`,
    );
    writeSource(
      'components/Part.svelte',
      `<script module>
  import 'through-component';
  export const label = 'x';
  export { row };
</script>
{#snippet row()}row{/snippet}`,
    );
    writeSource(
      'components/glob/One.svelte',
      `<script>import 'through-glob';</script>`,
    );

    const { errors, found } = await startDev(projectRoot, projectRoot);

    expect(errors).toEqual([]);
    expect(found).toEqual(expect.arrayContaining(names));
  });

  it.each([
    [
      'a template string',
      "<Code src={`<script>\nimport x from 'absent';\n</script>`} />",
    ],
    ['{@html}', '{@html "<script> x = ; </" + "script>"}'],
  ])('ignores a script tag inside %s', async (_where, markup) => {
    installPackages(projectRoot, 'good');
    writeSource(PAGE, `${markup}\n${titledPage()}`);
    writeSource('layout.svelte', `<script>import 'good';</script>`);

    const { errors, found } = await startDev(projectRoot, projectRoot);

    expect(errors).toEqual([]);
    expect(found).toContain('good');
  });

  it.each([
    [
      'a byte order mark',
      `\uFEFF<script>const load = () => import('good');</script>`,
    ],
    [
      'a dynamic import that only parses in its class',
      `<script>
  import 'good';
  class Loader { #path = './x.js'; load() { return import(this.#path); } }
</script>`,
    ],
  ])('finds the packages in a component with %s', async (_what, layout) => {
    installPackages(projectRoot, 'good');
    writeSource('layout.svelte', layout);

    const { errors, found } = await startDev(projectRoot, projectRoot);

    expect(errors).toEqual([]);
    expect(found).toContain('good');
  });

  it('finds packages when the tsconfig.json cannot be loaded', async () => {
    installPackages(projectRoot, 'good');
    writeSource('layout.svelte', `<script>import 'good';</script>`);
    writeSource('tsconfig.json', '{ "extends": "./absent.json" }');

    const { errors, found } = await startDev(projectRoot, projectRoot);

    expect(errors).toEqual([]);
    expect(found).toContain('good');
  });

  it.each([
    [
      'tsconfig.json',
      'tsconfig.json',
      '{ "compilerOptions": { "jsx": "react-jsx", "jsxImportSource": "ui" } }',
    ],
    [
      'tessera.config.js',
      'tessera.config.js',
      `export default { oxc: { jsx: { importSource: 'ui' } } };`,
    ],
  ])('finds the JSX runtime %s names', async (_where, file, source) => {
    installPackages(projectRoot, 'good', 'ui');
    writeSource(
      'node_modules/ui/package.json',
      '{ "name": "ui", "exports": { "./jsx-dev-runtime": "./index.js" } }',
    );
    writeSource(file, source);
    writeSource('components/Part.tsx', 'export default () => <b />;');
    writeSource(
      'layout.svelte',
      `<script>import 'good'; import './components/Part.tsx';</script>`,
    );

    const { errors, found } = await startDev(projectRoot, projectRoot);

    expect(errors).toEqual([]);
    expect(found).toEqual(
      expect.arrayContaining(['good', 'ui/jsx-dev-runtime']),
    );
  });

  it.each([
    ['names no runtime', '{}', ''],
    [
      'sets jsx to preserve',
      '{ "compilerOptions": { "jsx": "preserve" } }',
      '',
    ],
    ['turns oxc off', '{}', 'oxc: false,'],
  ])(
    'finds packages when a plugin compiles JSX and the course %s',
    async (_what, tsconfig, userConfig) => {
      installPackages(projectRoot, 'good', 'in-jsx');
      writeSource('tsconfig.json', tsconfig);
      writeSource(
        'tessera.config.js',
        `const jsx = {
  name: 'jsx',
  enforce: 'pre',
  transform: (_code, id) => (id.endsWith('.tsx') ? 'export default 1;' : null),
};
export default { ${userConfig} plugins: [jsx] };`,
      );
      writeSource(
        'components/Part.tsx',
        `import 'in-jsx'; export default () => <b />;`,
      );
      writeSource(
        'layout.svelte',
        `<script>import 'good'; import './components/Part.tsx';</script>`,
      );

      const { errors, found } = await startDev(projectRoot, projectRoot);

      expect(errors).toEqual([]);
      expect(found).toEqual(expect.arrayContaining(['good', 'in-jsx']));
    },
  );

  it('keeps the tsconfig an author sets for packages', async () => {
    writeSource(
      'tessera.config.js',
      `export default { optimizeDeps: { rolldownOptions: { tsconfig: './deps.json' } } };`,
    );
    const config = await resolveConfig(
      await resolveTesseraConfig(projectRoot, projectRoot, {
        command: 'serve',
        mode: 'development',
      }),
      'serve',
    );
    expect(config.optimizeDeps.rolldownOptions?.tsconfig).toBe('./deps.json');
  });

  const UNBUNDLED = 'export default = ;';
  const UNREADABLE = `export default 'abc;`;

  it.each([
    ['a page imports', '', 'index.js', UNBUNDLED],
    [
      'a page imports, with exports Vite cannot read,',
      '',
      'index.js',
      UNREADABLE,
    ],
    [
      'a page imports as a component',
      '',
      'Part.svelte',
      '<script>export let a; let b = $state(1);</script>{a}{b}',
    ],
    [
      'a page imports, with holdUntilCrawlEnd off',
      // Vite reports the failure twice only if it comes after the crawl ends.
      `const slow = {
  name: 'slow',
  load: (id) =>
    id.includes('broken') ? new Promise((done) => setTimeout(done, 500)) : null,
};
export default {
  optimizeDeps: { holdUntilCrawlEnd: false, rolldownOptions: { plugins: [slow] } },
};`,
      'index.js',
      UNBUNDLED,
    ],
    [
      'tessera.config.js includes',
      `export default { optimizeDeps: { include: ['broken/index.js'] } };`,
      'index.js',
      UNBUNDLED,
    ],
    [
      'tessera.config.js includes, with exports Vite cannot read,',
      `export default { optimizeDeps: { include: ['broken/index.js'] } };`,
      'index.js',
      UNREADABLE,
    ],
  ])(
    'keeps serving pages when a package %s cannot be bundled',
    async (_how, userConfig, file, source) => {
      installPackages(projectRoot, 'good', 'broken');
      writeSource(`node_modules/broken/${file}`, source);
      writeSource(
        PAGE,
        titledPage(`<script>import 'broken/${file}';</script>`),
      );
      writeSource('components/part.js', `import 'good';`);
      if (userConfig) writeSource('tessera.config.js', userConfig);
      const root = realpathSync(projectRoot);

      // Vitest fails a run on any unhandled rejection, so this has its own process.
      const child = spawn(
        process.execPath,
        [
          '--input-type=module',
          '--eval',
          `import { createServer } from 'vite';
const loader = await createServer({
  configFile: false,
  logLevel: 'silent',
  optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, ws: false, watch: null },
});
const module = await loader.ssrLoadModule(${JSON.stringify(resolve(import.meta.dirname, '../src/plugin/build-commands.ts'))});
await module.runDev(${JSON.stringify(root)}, ${JSON.stringify(root)});`,
        ],
        {
          cwd: resolve(import.meta.dirname, '..'),
          env: { ...process.env, NO_COLOR: '1' },
        },
      );
      onTestFinished(() => void child.kill());
      let output = '';
      child.stdout.on('data', (chunk) => (output += chunk));
      child.stderr.on('data', (chunk) => (output += chunk));

      await vi.waitUntil(
        () => child.exitCode !== null || output.includes('server restarted'),
        { timeout: 20_000 },
      );
      expect(child.exitCode, output).toBeNull();
      expect(output).toContain(`node_modules/broken/${file}`);

      const origin = /http:\/\/localhost:\d+/.exec(output)![0];
      // A second restart can refuse a request or leave its URL stale.
      await vi.waitFor(
        async () => {
          expect(child.exitCode, output).toBeNull();
          const part = await fetch(`${origin}/components/part.js`);
          const [, good] = /"(\/[^"]*\/deps\/good\.js[^"]*)"/.exec(
            await part.text(),
          )!;
          expect((await fetch(origin + good)).status).toBe(200);
        },
        { timeout: 5_000 },
      );

      await fetch(`${origin}/${PAGE}`);
      expect(child.exitCode, output).toBeNull();
    },
    30_000,
  );

  it('ignores a root component the course does not load', async () => {
    installPackages(projectRoot, 'good');
    writeSource('layout.svelte', `<script>import 'good';</script>`);
    writeSource('Old.svelte', `<script>import 'absent';</script>`);

    const { errors, found } = await startDev(projectRoot, projectRoot);

    expect(errors).toEqual([]);
    expect(found).toContain('good');
  });

  it("keeps a course's packages when another course's server starts", async () => {
    const workspace = projectRoot;
    installPackages(workspace, 'dep');
    writeFileSync(resolve(workspace, 'package.json'), '{}');
    const start = (name: string, body: string) => {
      projectRoot = resolve(workspace, 'courses', name);
      mkdirSync(resolve(projectRoot, 'pages'), { recursive: true });
      writeConfig('web');
      writeLessonPage(projectRoot);
      writeSource(PAGE, titledPage(body));
      return startDev(projectRoot, workspace);
    };

    const { server, depsOptimizer } = await start(
      'one',
      `<script>import 'dep';</script>`,
    );
    const dep = await vi.waitUntil(() => depsOptimizer.metadata.optimized.dep);
    const second = await start('two', '');
    await second.server.environments.client.waitForRequestsIdle();

    const url = depsOptimizer.getOptimizedDepId(dep);
    const origin = server.resolvedUrls!.local[0];
    const response = await fetch(new URL(`/@fs${url}`, origin));
    expect(response.status).toBe(200);
  });
});

describe('build browser target', () => {
  async function resolvedTarget(tesseraConfig?: string) {
    if (tesseraConfig) {
      writeFileSync(resolve(projectRoot, 'tessera.config.js'), tesseraConfig);
    }
    const env = { command: 'build', mode: 'production' } as const;
    const config = await resolveConfig(
      await resolveTesseraConfig(projectRoot, projectRoot, env),
      'build',
    );
    const { target, cssTarget } = config.environments.client.build;
    return [target, cssTarget];
  }

  function documentedTarget() {
    const ids: Record<string, string[]> = {
      'Chrome / Edge': ['chrome', 'edge'],
      Firefox: ['firefox'],
      'Safari / iOS Safari': ['safari', 'ios'],
    };
    const doc = readFileSync(
      new URL('../docs/export.md', import.meta.url),
      'utf-8',
    );
    const section = doc.split('## Supported browsers')[1].split('\n## ')[0];
    const rows = [...section.matchAll(/^\| ([^|]+?)\s*\| ([\d.]+)\s*\|\r?$/gm)];
    expect(rows.map(([, name]) => name)).toEqual(Object.keys(ids));
    return rows.flatMap(([, name, version]) =>
      ids[name].map((id) => id + version),
    );
  }

  it('pins JS and CSS to the browsers in docs/export.md', async () => {
    const documented = documentedTarget();
    expect(await resolvedTarget()).toEqual([documented, documented]);
  });

  it.each([
    ['build.target', `export default { build: { target: 'es2020' } };`],
    [
      'environments.client.build.target',
      `export default { environments: { client: { build: { target: 'es2020' } } } };`,
    ],
    [
      'a plugin that mutates config, like @vitejs/plugin-legacy',
      `export default { plugins: [{ name: 'p', config(c) {
        if (c.build?.target !== undefined) throw new Error('target already set');
        c.build = { ...c.build, target: 'es2020' };
      } }] };`,
    ],
    [
      'a post-ordered plugin config hook',
      `export default { plugins: [{ name: 'p', config: {
        order: 'post', handler: () => ({ build: { target: 'es2020' } }),
      } }] };`,
    ],
  ])('keeps a target set by %s in tessera.config.js', async (_, source) => {
    expect(await resolvedTarget(source)).toEqual(['es2020', 'es2020']);
  });
});

describe('dev revalidation', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const lessonDir = 'pages/01-section/01-lesson';
  let watcher: EventEmitter;

  // Vite runs the hook configureServer returns once every plugin has configured the server.
  function configure(validation: Plugin): void {
    watcher = new EventEmitter();
    (validation.configureServer as any).call(validation, { watcher })();
  }

  function startDev(): Plugin {
    writeLessonPage(projectRoot);
    writeConfig('web');
    const validation = findPlugin('tessera:validation', 'serve');
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    configure(validation);
    return validation;
  }

  function notify(
    validation: Plugin,
    file: string,
    { read = () => '' as unknown, type = 'update' } = {},
  ) {
    return (validation.hotUpdate as any).call(
      { environment: { name: 'client' } },
      { type, file: normalizePath(resolve(projectRoot, file)), read },
    );
  }

  async function hotUpdate(...change: Parameters<typeof notify>) {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    notify(...change);
    await vi.runAllTimersAsync();
    return errors;
  }

  // The watcher reports a folder to its own listeners, not to the hotUpdate hook.
  async function folderChange(event: 'addDir' | 'unlinkDir', dir: string) {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    watcher.emit(event, resolve(projectRoot, dir));
    await vi.runAllTimersAsync();
    return errors;
  }

  it.each([
    'course.config.js',
    'course.runtime.js',
    'layout.svelte',
    'quiz.svelte',
    'pages/01-section/_meta.js',
    `${lessonDir}/page.svelte`,
  ])('revalidates when %s changes', async (file) => {
    const validation = startDev();
    writeConfigSource('export default {');

    expect(await hotUpdate(validation, file)).toHaveBeenCalledWith(
      expect.stringContaining('course.config.js: could not parse'),
    );
  });

  it.each(['assets/logo.svg', 'pages/01-section/notes.md', 'notes.svelte'])(
    'does not revalidate when %s changes',
    async (file) => {
      const validation = startDev();
      writeConfigSource('export default {');

      expect(await hotUpdate(validation, file)).not.toHaveBeenCalled();
    },
  );

  it.each(['create', 'delete'])(
    'revalidates on an asset %s without reading the asset',
    async (type) => {
      const validation = startDev();
      writeConfigSource('export default {');
      const read = vi.fn();

      const errors = await hotUpdate(validation, 'assets/logo.svg', {
        read,
        type,
      });

      expect(errors).toHaveBeenCalledOnce();
      expect(read).not.toHaveBeenCalled();
    },
  );

  it.each(['addDir', 'unlinkDir'] as const)(
    'revalidates on a folder %s under pages/',
    async (event) => {
      startDev();
      writeConfigSource('export default {');

      expect(
        await folderChange(event, 'pages/02-empty'),
      ).toHaveBeenCalledOnce();
    },
  );

  it('does not revalidate on a folder change outside pages/', async () => {
    startDev();
    writeConfigSource('export default {');

    expect(await folderChange('addDir', 'assets/icons')).not.toHaveBeenCalled();
  });

  it.each(['assets', lessonDir])(
    'validates once for files the watcher reports apart under %s',
    async (dir) => {
      const validation = startDev();
      writeConfigSource('export default {');

      notify(validation, `${dir}/a.svelte`, { type: 'create' });
      await vi.advanceTimersByTimeAsync(30);
      expect(
        await hotUpdate(validation, `${dir}/b.svelte`, { type: 'create' }),
      ).toHaveBeenCalledOnce();
    },
  );

  it('leaves the hot update to Vite without waiting for the validation', () => {
    const validation = startDev();
    writeConfigSource('export default {');

    expect(notify(validation, 'course.config.js')).toBeUndefined();
  });

  it('waits for a save that starts while another is read', async () => {
    const validation = startDev();
    writeConfigSource('');
    const slowSave = async () => {
      await new Promise((done) => setTimeout(done, 200));
      writeConfig('web');
    };

    const [errors] = await Promise.all([
      hotUpdate(validation, 'layout.svelte'),
      hotUpdate(validation, 'course.config.js', { read: slowSave }),
    ]);

    expect(errors).not.toHaveBeenCalled();
  });

  it('revalidates a file that is gone before it can be read', async () => {
    const validation = startDev();
    rmSync(resolve(projectRoot, 'course.config.js'));

    const errors = await hotUpdate(validation, 'course.config.js', {
      read: () => Promise.reject(new Error('ENOENT')),
    });

    expect(errors).toHaveBeenCalledWith(
      expect.stringContaining('course.config.js: not found in project root'),
    );
  });

  it('revalidates a deleted file without waiting on a read of it', async () => {
    const validation = startDev();
    rmSync(resolve(projectRoot, 'course.config.js'));
    const read = vi.fn();

    const errors = await hotUpdate(validation, 'course.config.js', {
      read,
      type: 'delete',
    });

    expect(errors).toHaveBeenCalledWith(
      expect.stringContaining('course.config.js: not found in project root'),
    );
    expect(read).not.toHaveBeenCalled();
  });

  it('reports a validation that throws instead of failing the hot update', async () => {
    const validation = startDev();
    vi.spyOn(validationModule, 'validateProject').mockImplementation(() => {
      throw new Error('ENOENT: no such file or directory');
    });

    expect(
      await hotUpdate(validation, 'course.config.js'),
    ).toHaveBeenCalledWith(
      expect.stringContaining('validation could not run: ENOENT'),
    );
  });

  it('reports errors on a restart instead of failing it', async () => {
    let validation = startDev();
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const infos = vi.spyOn(console, 'log').mockImplementation(() => {});
    // Vite builds the restarted server's plugins before it closes the old server.
    const restart = async () => {
      const rebuilt = findPlugin('tessera:validation', 'serve');
      configure(rebuilt);
      (validation.closeServer as any).call(validation, { reason: 'restart' });
      validation = rebuilt;
      await vi.runAllTimersAsync();
    };

    writeConfigSource('export default {');
    await restart();
    expect(errors).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining('course.config.js: could not parse'),
    );

    writeConfig('web');
    await restart();
    expect(infos).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining('validation errors resolved'),
    );
  });

  it('reports every standing warning again on a restart', async () => {
    const validation = startDev();
    const warnings = vi.mocked(console.warn);
    const standing = warnings.mock.calls.length;
    expect(standing).toBeGreaterThan(0);

    configure(validation);
    await vi.runAllTimersAsync();
    expect(warnings).toHaveBeenCalledTimes(standing * 2);
  });

  it('refuses to start a server on a project with errors', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    writeConfigSource('export default {');
    const validation = findPlugin('tessera:validation', 'serve');

    expect(() => configure(validation)).toThrow('Tessera validation failed');
  });

  it('refuses a project with errors again once its server has closed', () => {
    const validation = startDev();
    vi.spyOn(console, 'error').mockImplementation(() => {});

    (validation.closeServer as any).call(validation, { reason: 'close' });
    writeConfigSource('export default {');

    expect(() => configure(validation)).toThrow('Tessera validation failed');
  });

  it('refuses a project with errors after a start that another plugin failed', () => {
    writeLessonPage(projectRoot);
    writeConfig('web');
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const failed = findPlugin('tessera:validation', 'serve');
    (failed.configureServer as any).call(failed, {
      watcher: new EventEmitter(),
    });

    writeConfigSource('export default {');
    const validation = findPlugin('tessera:validation', 'serve');

    expect(() => configure(validation)).toThrow('Tessera validation failed');
  });

  it('keeps revalidating when another server on the same root closes', async () => {
    const validation = startDev();
    const other = findPlugin('tessera:validation', 'serve');
    configure(other);
    (other.closeServer as any).call(other, { reason: 'close' });
    writeConfigSource('export default {');

    expect(await hotUpdate(validation, 'course.config.js')).toHaveBeenCalled();
  });

  it('validates once when a restart lands inside a burst', async () => {
    const validation = startDev();
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    writeConfigSource('export default {');

    notify(validation, 'course.config.js');
    const rebuilt = findPlugin('tessera:validation', 'serve');
    configure(rebuilt);
    (validation.closeServer as any).call(validation, { reason: 'restart' });
    await vi.runAllTimersAsync();

    expect(errors).toHaveBeenCalledOnce();
  });

  it('says when the errors it reported are resolved', async () => {
    const validation = startDev();
    const infos = vi.spyOn(console, 'log').mockImplementation(() => {});

    await hotUpdate(validation, 'course.config.js');
    writeConfigSource('export default {');
    await hotUpdate(validation, 'course.config.js');
    expect(infos).not.toHaveBeenCalled();

    writeConfig('web');
    await hotUpdate(validation, 'course.config.js');
    await hotUpdate(validation, 'course.config.js');
    expect(infos).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining('validation errors resolved'),
    );
  });

  it('reports a warning once and an error on every save', async () => {
    const withUnknownField = `export default { title: "T", language: "en", export: { standard: "web" }, extra: 1 };`;
    const validation = startDev();
    const warnings = vi.mocked(console.warn);
    const save = async (source: string) => {
      writeConfigSource(source);
      return hotUpdate(validation, 'course.config.js');
    };

    expect(warnings).toHaveBeenCalled();
    warnings.mockClear();

    await save(withUnknownField);
    expect(warnings).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining('unknown field "extra"'),
    );
    warnings.mockClear();

    const errors = await save('export default {');
    await save('export default {');
    expect(errors).toHaveBeenCalledTimes(2);

    await save(withUnknownField);
    expect(warnings).not.toHaveBeenCalled();
  });

  const scormConfig = (endpoint: string) =>
    `export default { title: "T", language: "en", export: { standard: "scorm12" }, xapi: { id: "lrs", endpoint: "${endpoint}", activityId: "https://example.com/course", auth: "eDp5", actorAccountHomePage: "https://example.com" } };`;

  const writeGradedPage = (name: string, weight?: number) =>
    writeFileSync(
      resolve(projectRoot, lessonDir, name),
      `<script module>export const pageConfig = { graded: true${weight ? `, weight: ${weight}` : ''} };</script>`,
    );

  it.each<[string, string, () => void, () => void]>([
    [
      'unknown field "extra"',
      'course.config.js',
      () =>
        writeConfigSource(
          `export default { title: "T", language: "en", extra: 1 };`,
        ),
      () => writeConfigSource(`export default { title: "T", language: "en" };`),
    ],
    [
      'xapi.endpoint should end with a slash',
      'course.config.js',
      () => writeConfigSource(scormConfig('https://lrs.example/xapi')),
      () => writeConfigSource(scormConfig('https://lrs.example/xapi/')),
    ],
    [
      'outside the section/lesson structure',
      'pages/stray.svelte',
      () => writeFileSync(resolve(projectRoot, 'pages/stray.svelte'), ''),
      () => rmSync(resolve(projectRoot, 'pages/stray.svelte')),
    ],
    // The watcher reports nothing for a link that does not resolve, so another save stands in.
    [
      'symlink does not resolve',
      `${lessonDir}/page.svelte`,
      () =>
        symlinkSync('missing', resolve(projectRoot, lessonDir, 'gone.svelte')),
      () => rmSync(resolve(projectRoot, lessonDir, 'gone.svelte')),
    ],
    [
      'graded without a pageConfig.weight',
      `${lessonDir}/unweighted.svelte`,
      () => {
        writeGradedPage('weighted.svelte', 2);
        writeGradedPage('unweighted.svelte');
      },
      () => rmSync(resolve(projectRoot, lessonDir, 'unweighted.svelte')),
    ],
  ])(
    'reports a "%s" warning that comes back while an unrelated error stands',
    async (warning, file, raise, clear) => {
      const validation = startDev();
      writeFileSync(
        resolve(projectRoot, lessonDir, 'broken.svelte'),
        '<script module>export const pageConfig = makeConfig();</script>',
      );
      const warnings = vi.mocked(console.warn);
      const expected = expect.stringContaining(warning);
      const change = async (apply: () => void) => {
        apply();
        await hotUpdate(validation, file);
      };

      await change(raise);
      await change(clear);
      expect(warnings).toHaveBeenCalledWith(expected);
      warnings.mockClear();

      await change(raise);
      expect(warnings).toHaveBeenCalledWith(expected);
    },
  );

  it('reports an empty section again when its folder comes back', async () => {
    startDev();
    const warnings = vi.mocked(console.warn);
    const expected = expect.stringContaining('section has no pages');
    const dir = 'pages/02-empty';

    mkdirSync(resolve(projectRoot, dir));
    await folderChange('addDir', dir);
    expect(warnings).toHaveBeenCalledWith(expected);
    rmSync(resolve(projectRoot, dir), { recursive: true });
    await folderChange('unlinkDir', dir);
    warnings.mockClear();

    mkdirSync(resolve(projectRoot, dir));
    await folderChange('addDir', dir);
    expect(warnings).toHaveBeenCalledWith(expected);
  });

  it('reports a warning that comes back on one page while another cannot be parsed', async () => {
    const validation = startDev();
    const warnings = vi.mocked(console.warn);
    const savePage = async (name: string, source: string) => {
      writeFileSync(resolve(projectRoot, lessonDir, name), source);
      await hotUpdate(validation, `${lessonDir}/${name}`);
    };
    const weighted =
      '<script module>export const pageConfig = { title: "Other", weight: 2 };</script>';

    await savePage(
      'broken.svelte',
      '<script module>export const pageConfig = {</script>',
    );
    await savePage('other.svelte', weighted);
    await savePage('other.svelte', titledPage('<h1>Other</h1>', 'Other'));
    warnings.mockClear();

    await savePage('other.svelte', weighted);
    expect(warnings).toHaveBeenCalledWith(
      expect.stringContaining('other.svelte: pageConfig.weight only applies'),
    );
  });

  const xapiConfig = `export default { title: "T", language: "en", export: { standard: "scorm12" }, xapi: { id: "lrs", endpoint: "https://lrs.example/xapi/", activityId: "https://example.com/course", actorAccountHomePage: "https://example.com" } };`;

  it.each([
    [
      `${lessonDir}/page.svelte`,
      '<script module>export const pageConfig = { weight: 2 };</script>',
      '<script module>export const pageConfig = {</script>',
    ],
    [
      `${lessonDir}/page.svelte`,
      '<script module>export const pageConfig = { weight: 2 };</script>',
      '<script module>export const pageConfig = { weight: w };</script>',
    ],
    [
      `${lessonDir}/_meta.js`,
      `export default { title: "Lesson", pages: ["page", "page"] };`,
      'export default {',
    ],
    [
      `${lessonDir}/_meta.js`,
      `export default { title: "Lesson", pages: ["page", "page"] };`,
      `export default { title: "Lesson", pages: "page" };`,
    ],
    [
      'course.config.js',
      `export default { title: "T", language: "en", export: { standard: "web" }, completion: { mode: "percentage", trigger: "page" } };`,
      `export default { title: "T", language: "en", export: { standard: "web" }, completion: "percentage" };`,
    ],
    [
      'course.config.js',
      `export default { title: "T", language: "en", export: { standard: "scorm12", csp: false } };`,
      `export default { title: "T", language: "en", export: { standard: "scrom12", csp: false } };`,
    ],
    [
      'course.runtime.js',
      `export const xapi = { lrs: { auth: () => "Basic eDp5", actor: () => ({}) } };`,
      'export const xapi = {',
      xapiConfig,
    ],
  ])(
    'does not repeat a standing warning once the error in %s is fixed',
    async (file, source, typo, config?: string) => {
      const validation = startDev();
      if (config) writeConfigSource(config);
      const warnings = vi.mocked(console.warn);
      const save = async (content: string) => {
        writeFileSync(resolve(projectRoot, file), content);
        await hotUpdate(validation, file);
      };
      warnings.mockClear();

      await save(source);
      expect(warnings).toHaveBeenCalled();
      warnings.mockClear();

      await save(typo);
      await save(source);
      expect(warnings).not.toHaveBeenCalled();
    },
  );
});
