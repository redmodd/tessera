import { afterEach, describe, it, expect, beforeEach, vi } from 'vitest';
import {
  chmodSync,
  mkdirSync,
  writeFileSync,
  existsSync,
  readFileSync,
  readdirSync,
  symlinkSync,
} from 'node:fs';
import { resolve } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { LMS_MANIFESTS, createZip, runExport } from '../src/plugin/export.js';
import { mergeCourseConfig } from '../src/plugin/index.js';
import { STANDARDS } from '../src/runtime/standards.js';
import { tempDir } from './helpers.js';

let testRoot: string;

const DIST_FILES = ['assets/main.js', 'assets/style.css', 'index.html'];

function createDistDir(root: string): string {
  const distDir = resolve(root, 'dist');
  mkdirSync(distDir, { recursive: true });
  writeFileSync(resolve(distDir, 'index.html'), '<html></html>', 'utf-8');
  mkdirSync(resolve(distDir, 'assets'), { recursive: true });
  writeFileSync(
    resolve(distDir, 'assets', 'main.js'),
    'console.log("hi")',
    'utf-8',
  );
  writeFileSync(resolve(distDir, 'assets', 'style.css'), 'body {}', 'utf-8');
  return distDir;
}

beforeEach(() => {
  testRoot = tempDir();
});

const scormXml = (
  standard: 'scorm12' | 'scorm2004',
  config: Parameters<typeof mergeCourseConfig>[0],
) =>
  LMS_MANIFESTS[standard].generate(
    mergeCourseConfig(config),
    createDistDir(testRoot),
    false,
  );

// ---- SCORM 1.2 Manifest ----

describe('SCORM 1.2 manifest', () => {
  it('generates valid XML with correct schema', () => {
    const xml = scormXml('scorm12', { title: 'My Course' });

    expect(xml).toContain('<?xml version="1.0"');
    expect(xml).toContain(
      'xmlns="http://www.imsproject.org/xsd/imscp_rootv1p1p2"',
    );
    expect(xml).toContain(
      'xmlns:adlcp="http://www.adlnet.org/xsd/adlcp_rootv1p2"',
    );
    expect(xml).toContain('<schemaversion>1.2</schemaversion>');
    expect(xml).toContain('adlcp:scormtype="sco"');
    expect(xml).not.toContain('imsss');
  });

  it('includes course title', () => {
    const xml = scormXml('scorm12', { title: 'My Course' });
    expect(xml).toContain('<title>My Course</title>');
  });

  it('escapes XML special characters in title', () => {
    const xml = scormXml('scorm12', { title: 'A & B <Course>' });
    expect(xml).toContain('<title>A &amp; B &lt;Course&gt;</title>');
  });

  it('lists all files in dist/', () => {
    const xml = scormXml('scorm12', { title: 'Test' });

    expect(xml).toContain('<file href="index.html" />');
    expect(xml).toContain('<file href="assets/main.js" />');
    expect(xml).toContain('<file href="assets/style.css" />');
  });

  it('references index.html as resource href', () => {
    const xml = scormXml('scorm12', { title: 'Test' });
    expect(xml).toMatch(/href="index.html">/);
  });

  it('declares xsi namespace and schemaLocation pairs', () => {
    const xml = scormXml('scorm12', { title: 'Test' });
    expect(xml).toContain(
      'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"',
    );
    expect(xml).toContain(
      'http://www.imsproject.org/xsd/imscp_rootv1p1p2 imscp_rootv1p1p2.xsd',
    );
    expect(xml).toContain(
      'http://www.adlnet.org/xsd/adlcp_rootv1p2 adlcp_rootv1p2.xsd',
    );
  });

  it('declares passingScore as adlcp:masteryscore on the item', () => {
    const xml = scormXml('scorm12', {
      title: 'Test',
      completion: { mode: 'quiz' },
      scoring: { passingScore: 72.5 },
    });
    expect(xml).toMatch(
      /<item identifier="item-1" identifierref="res-1">\s*<title>Test<\/title>\s*<adlcp:masteryscore>72\.5<\/adlcp:masteryscore>\s*<\/item>/,
    );
  });

  it('defaults adlcp:masteryscore to 70', () => {
    const xml = scormXml('scorm12', {
      title: 'Test',
      completion: { mode: 'quiz' },
    });
    expect(xml).toContain('<adlcp:masteryscore>70</adlcp:masteryscore>');
  });

  it('omits adlcp:masteryscore in manual mode, even with a passingScore', () => {
    const xml = scormXml('scorm12', {
      title: 'Test',
      completion: { mode: 'manual' },
      scoring: { passingScore: 80 },
    });
    expect(xml).not.toContain('masteryscore');
  });
});

// ---- SCORM 2004 Manifest ----

describe('SCORM 2004 manifest', () => {
  it('generates valid XML with correct schema', () => {
    const xml = scormXml('scorm2004', { title: 'My Course' });

    expect(xml).toContain('xmlns="http://www.imsglobal.org/xsd/imscp_v1p1"');
    expect(xml).toContain('xmlns:adlcp="http://www.adlnet.org/xsd/adlcp_v1p3"');
    expect(xml).toContain('<schemaversion>2004 4th Edition</schemaversion>');
  });

  it('uses capital T in scormType', () => {
    const xml = scormXml('scorm2004', { title: 'Test' });
    expect(xml).toContain('adlcp:scormType="sco"');
  });

  it('does not declare adlcp:masteryscore', () => {
    const xml = scormXml('scorm2004', { title: 'Test' });
    expect(xml).not.toContain('masteryscore');
  });

  it('declares passingScore as the primary objective minNormalizedMeasure on the item', () => {
    const xml = scormXml('scorm2004', {
      title: 'Test',
      completion: { mode: 'quiz' },
      scoring: { passingScore: 72.5 },
    });
    expect(xml).toMatch(
      /<item [^>]*>\s*<title>Test<\/title>\s*<imsss:sequencing>/,
    );
    expect(xml).toContain(
      '<imsss:primaryObjective objectiveID="primary" satisfiedByMeasure="true">',
    );
    expect(xml).toContain(
      '<imsss:minNormalizedMeasure>0.725</imsss:minNormalizedMeasure>',
    );
    // imsss:sequencing is an xs:sequence: deliveryControls follows objectives.
    expect(xml).toMatch(
      /<\/imsss:objectives>\s*<imsss:deliveryControls [^>]*\/>\s*<\/imsss:sequencing>/,
    );
  });

  it('leaves completion and success to the content, so the LMS never fills in its own', () => {
    const xml = scormXml('scorm2004', { title: 'Test' });
    expect(xml).toMatch(
      /<item [^>]*>\s*<title>Test<\/title>\s*<imsss:sequencing>\s*<imsss:deliveryControls completionSetByContent="true" objectiveSetByContent="true"\/>\s*<\/imsss:sequencing>\s*<\/item>/,
    );
  });

  it('defaults minNormalizedMeasure to 0.7', () => {
    const xml = scormXml('scorm2004', {
      title: 'Test',
      completion: { mode: 'quiz' },
    });
    expect(xml).toContain(
      '<imsss:minNormalizedMeasure>0.7</imsss:minNormalizedMeasure>',
    );
  });

  it('omits the objective in manual mode, even with a passingScore', () => {
    const xml = scormXml('scorm2004', {
      title: 'Test',
      completion: { mode: 'manual' },
      scoring: { passingScore: 80 },
    });
    expect(xml).not.toContain('imsss:objectives');
    expect(xml).toContain('objectiveSetByContent="true"');
  });

  it('lists all files', () => {
    const xml = scormXml('scorm2004', { title: 'Test' });
    expect(xml).toContain('<file href="index.html" />');
    expect(xml).toContain('<file href="assets/main.js" />');
  });

  it('declares xsi namespace and schemaLocation pairs', () => {
    const xml = scormXml('scorm2004', { title: 'Test' });
    expect(xml).toContain(
      'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"',
    );
    expect(xml).toContain(
      'http://www.imsglobal.org/xsd/imscp_v1p1 imscp_v1p1.xsd',
    );
    expect(xml).toContain(
      'http://www.adlnet.org/xsd/adlcp_v1p3 adlcp_v1p3.xsd',
    );
    expect(xml).toContain('xmlns:imsss="http://www.imsglobal.org/xsd/imsss"');
    expect(xml).toContain('http://www.imsglobal.org/xsd/imsss imsss_v1p0.xsd');
  });
});

// ---- CMI5 XML ----

describe('cmi5 manifest', () => {
  const cmi5Xml = (
    config: Parameters<typeof mergeCourseConfig>[0],
    hasRequiredGradedPage = true,
  ) =>
    LMS_MANIFESTS.cmi5.generate(
      mergeCourseConfig(config),
      testRoot,
      hasRequiredGradedPage,
    );

  it('generates valid XML with course structure', () => {
    const xml = cmi5Xml({
      title: 'My Course',
      description: 'A great course',
      language: 'fr-CA',
      scoring: { passingScore: 80 },
    });

    expect(xml).toContain('<?xml version="1.0"');
    expect(xml).toContain(
      'xmlns="https://w3id.org/xapi/profiles/cmi5/v1/CourseStructure.xsd"',
    );
    expect(xml).toContain('<langstring lang="fr-CA">My Course</langstring>');
    expect(xml).toContain(
      '<langstring lang="fr-CA">A great course</langstring>',
    );
  });

  it('sets masteryScore from passingScore, separated from the preceding attribute', () => {
    const xml = cmi5Xml({
      title: 'Test',
      completion: { mode: 'quiz' },
      scoring: { passingScore: 80 },
    });
    expect(xml).toContain('moveOn="CompletedAndPassed" masteryScore="0.8">');
  });

  it('defaults masteryScore to 0.7', () => {
    const xml = cmi5Xml({ title: 'Test', completion: { mode: 'quiz' } });
    expect(xml).toContain('masteryScore="0.7"');
  });

  it('omits masteryScore under percentage completion', () => {
    const xml = cmi5Xml({ title: 'Test', completion: { mode: 'percentage' } });
    expect(xml).not.toContain('masteryScore');
  });

  it('omits masteryScore in manual mode', () => {
    const xml = cmi5Xml({ title: 'Test', completion: { mode: 'manual' } });
    expect(xml).not.toContain('masteryScore');
    expect(xml).toContain('moveOn="Completed">');
  });

  it('includes URN IRIs for course and AU ids', () => {
    const xml = cmi5Xml({ title: 'Test' });
    // cmi5 / xs:anyURI requires course/AU ids to be valid IRIs. We emit
    // `urn:tessera:course:<hex>` and `urn:tessera:au:<hex>` — matching the
    // RFC 8141 URN syntax with a stable hash so re-exports keep the same ids.
    const urnPattern = /urn:tessera:(course|au):[0-9a-f]{32}/g;
    const ids = xml.match(urnPattern);
    expect(ids).not.toBeNull();
    expect(ids!.length).toBeGreaterThanOrEqual(2);
    expect(ids!.some((s) => s.startsWith('urn:tessera:course:'))).toBe(true);
    expect(ids!.some((s) => s.startsWith('urn:tessera:au:'))).toBe(true);
    // Course and AU must have different ids.
    const courseId = ids!.find((s) => s.startsWith('urn:tessera:course:'));
    const auId = ids!.find((s) => s.startsWith('urn:tessera:au:'));
    expect(courseId).not.toBe(auId);
  });

  it('derives distinct ids from the course id, not the title', () => {
    const idOf = (config: Parameters<typeof cmi5Xml>[0]) =>
      cmi5Xml(config).match(/urn:tessera:course:[0-9a-f]{32}/)![0];
    // Same title, different id → different activity id (no LRS record clash).
    expect(idOf({ title: 'Onboarding', id: 'urn:uuid:a' })).not.toBe(
      idOf({ title: 'Onboarding', id: 'urn:uuid:b' }),
    );
    // Same id → stable across re-export.
    expect(idOf({ title: 'Onboarding', id: 'urn:uuid:a' })).toBe(
      idOf({ title: 'Renamed', id: 'urn:uuid:a' }),
    );
    // Whitespace-only id is treated as no id (matches the WebAdapter).
    expect(idOf({ title: 'Onboarding', id: '   ' })).toBe(
      idOf({ title: 'Onboarding' }),
    );
  });

  it('drops to Completed when a percentage course sends no verdict', () => {
    const xml = cmi5Xml({
      title: 'Test',
      completion: { mode: 'percentage' },
      success: { from: 'none' },
    });
    expect(xml).toContain('moveOn="Completed"');
  });

  it('drops to Completed when a quiz criterion has nothing to judge', () => {
    // An informational course, or one whose graded pages are all optional:
    // the criterion resolves to "quiz", but the runtime may never send a
    // verdict, so CompletedAndPassed could leave the AU unsatisfiable.
    const xml = cmi5Xml(
      { title: 'Test', completion: { mode: 'percentage' } },
      false,
    );
    expect(xml).toContain('moveOn="Completed"');
  });

  it('denies satisfaction to an asserted failure, with nothing graded', () => {
    const xml = cmi5Xml(
      {
        title: 'Test',
        completion: { mode: 'manual' },
        success: { from: 'fixed', status: 'failed' },
      },
      false,
    );
    expect(xml).toContain('moveOn="CompletedAndPassed"');
  });

  it('needs a Passed for a quiz verdict under manual completion, but declares no pass mark', () => {
    const xml = cmi5Xml({
      title: 'Test',
      completion: { mode: 'manual' },
      success: { from: 'quiz' },
      scoring: { passingScore: 70 },
    });
    expect(xml).toContain('moveOn="CompletedAndPassed"');
    expect(xml).not.toContain('masteryScore');
  });

  it('drops to Completed when a quiz-mode course sends no verdict', () => {
    const xml = cmi5Xml({
      title: 'Test',
      completion: { mode: 'quiz' },
      success: { from: 'none' },
      scoring: { passingScore: 80 },
    });
    expect(xml).toContain('moveOn="Completed"');
    expect(xml).not.toContain('masteryScore');
  });

  it('uses moveOn=CompletedAndPassed for graded (quiz-mode) courses', () => {
    // A learner who finishes a graded course without passing the quiz
    // should NOT be granted satisfaction. cmi5 §13.1.4 — CompletedAndPassed
    // requires both Completed AND Passed before the LMS rolls up.
    const xml = cmi5Xml({
      title: 'Test',
      completion: { mode: 'quiz' },
    });
    expect(xml).toContain('moveOn="CompletedAndPassed"');
  });

  it('defaults moveOn to CompletedAndPassed when no completion config supplied', () => {
    const xml = cmi5Xml({ title: 'Test' });
    expect(xml).toContain('moveOn="CompletedAndPassed"');
  });

  it('emits launchMethod attribute on <au> (defaults to AnyWindow)', () => {
    // The cmi5 CourseStructure XSD requires `launchMethod` on every
    // <au>; importers that validate against the schema reject the
    // manifest without it.
    const xml = cmi5Xml({ title: 'Test' });
    expect(xml).toMatch(/<au\b[^>]*\blaunchMethod="AnyWindow"/);
  });

  it('emits url as a child element of <au>, not an attribute', () => {
    // cmi5 CourseStructure.xsd requires <au> to contain <url> as a child
    // element (between <description> and any <objectives>). Emitting
    // `url="index.html"` as an attribute makes the manifest fail XSD
    // validation in conformant LMS importers (e.g., SCORM Cloud).
    const xml = cmi5Xml({ title: 'Test' });
    expect(xml).toContain('<url>index.html</url>');
    expect(xml).not.toMatch(/<au\b[^>]*\burl=/);
  });

  it('escapes XML special characters', () => {
    const xml = cmi5Xml({
      title: 'A & B',
      description: '<script>alert("xss")</script>',
    });
    expect(xml).toContain('A &amp; B');
    expect(xml).toContain('&lt;script&gt;');
    expect(xml).not.toContain('<script>');
  });
});

describe('xAPI manifest', () => {
  const tincanXml = (config: Parameters<typeof mergeCourseConfig>[0]) =>
    LMS_MANIFESTS.xapi.generate(mergeCourseConfig(config), testRoot, false);

  it('tags the name, description and launch with the course language', () => {
    const xml = tincanXml({
      title: 'Mon cours',
      description: 'Bases',
      language: 'fr',
    });
    expect(xml).toContain('<name lang="fr">Mon cours</name>');
    expect(xml).toContain('<description lang="fr">Bases</description>');
    expect(xml).toContain('<launch lang="fr">index.html</launch>');
  });

  it('emits a tincan.xml with a stable activity id and the title', () => {
    const xml = tincanXml({ title: 'My Course' });
    expect(xml).toContain('xmlns="http://projecttincan.com/tincan.xsd"');
    expect(xml).toMatch(
      /<activity id="urn:tessera:au:[0-9a-f]{32}" type="http:\/\/adlnet\.gov\/expapi\/activities\/course">/,
    );
    expect(xml).toContain('My Course');
    // No xAPI version field exists in the tincan schema.
    expect(xml).not.toMatch(/1\.0\.3|2\.0/);
  });

  it('is identical regardless of which xapi version will run', () => {
    expect(tincanXml({ title: 'Same' })).toBe(tincanXml({ title: 'Same' }));
  });
});

// ---- ZIP Packaging ----

describe('createZip', () => {
  it('creates a zip file from dist directory', async () => {
    const distDir = createDistDir(testRoot);
    const zipPath = resolve(testRoot, 'output.zip');
    await createZip(distDir, zipPath);

    const files = unzipSync(readFileSync(zipPath));
    expect(Object.keys(files).sort()).toEqual(DIST_FILES);
    expect(strFromU8(files['assets/main.js'])).toBe('console.log("hi")');
  });

  it('zips a symlink that loops back to a parent folder once', async () => {
    const distDir = createDistDir(testRoot);
    symlinkSync('..', resolve(distDir, 'assets', 'media'), 'junction');
    const zipPath = resolve(testRoot, 'output.zip');
    await createZip(distDir, zipPath);

    expect(Object.keys(unzipSync(readFileSync(zipPath))).sort()).toEqual(
      DIST_FILES,
    );
  });

  it('leaves out a symlink that does not resolve', async () => {
    const distDir = createDistDir(testRoot);
    symlinkSync('gone.png', resolve(distDir, 'assets', 'old.png'), 'junction');
    const zipPath = resolve(testRoot, 'output.zip');
    await createZip(distDir, zipPath);

    expect(Object.keys(unzipSync(readFileSync(zipPath))).sort()).toEqual(
      DIST_FILES,
    );
  });
});

// ---- runExport Integration ----

function seedExport(name: string): string {
  mkdirSync(resolve(testRoot, 'exports'), { recursive: true });
  const zipPath = resolve(testRoot, 'exports', name);
  writeFileSync(zipPath, 'old');
  return zipPath;
}

describe('runExport', () => {
  const STAMP = '20261227T053012Z';

  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ['Date'],
      now: new Date('2026-12-27T05:30:12.345Z'),
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('web export does not create a zip', async () => {
    await runExport(
      testRoot,
      createDistDir(testRoot),
      mergeCourseConfig({
        title: 'Test',
        version: '1.0.0',
      }),
      STANDARDS.web,
      true,
    );
    // No zip should exist
    expect(readdirSync(testRoot)).toEqual(['dist']);
  });

  it('scorm12 export creates imsmanifest.xml and zip', async () => {
    await runExport(
      testRoot,
      createDistDir(testRoot),
      mergeCourseConfig({
        title: 'Test Course',
        version: '2.0.0',
      }),
      STANDARDS.scorm12,
      true,
    );

    // Check manifest was written to dist
    expect(existsSync(resolve(testRoot, 'dist', 'imsmanifest.xml'))).toBe(true);

    // Check zip was created
    const zipPath = resolve(
      testRoot,
      'exports',
      `test-course-2.0.0-scorm12-${STAMP}.zip`,
    );
    expect(existsSync(zipPath)).toBe(true);

    // Manifest content is valid
    const manifest = readFileSync(
      resolve(testRoot, 'dist', 'imsmanifest.xml'),
      'utf-8',
    );
    expect(manifest).toContain('<schemaversion>1.2</schemaversion>');
  });

  it('scorm2004 export creates imsmanifest.xml and zip', async () => {
    await runExport(
      testRoot,
      createDistDir(testRoot),
      mergeCourseConfig({
        title: 'Test Course',
        version: '1.0.0',
      }),
      STANDARDS.scorm2004,
      true,
    );

    expect(existsSync(resolve(testRoot, 'dist', 'imsmanifest.xml'))).toBe(true);
    expect(
      existsSync(
        resolve(
          testRoot,
          'exports',
          `test-course-1.0.0-scorm2004-${STAMP}.zip`,
        ),
      ),
    ).toBe(true);

    const manifest = readFileSync(
      resolve(testRoot, 'dist', 'imsmanifest.xml'),
      'utf-8',
    );
    expect(manifest).toContain(
      '<schemaversion>2004 4th Edition</schemaversion>',
    );
  });

  it('cmi5 export creates cmi5.xml and zip', async () => {
    await runExport(
      testRoot,
      createDistDir(testRoot),
      {
        title: 'Test Course',
        language: 'en',
        version: '1.0.0',
        completion: { mode: 'quiz' },
        scoring: { passingScore: 80 },
      },
      STANDARDS.cmi5,
      true,
    );

    expect(existsSync(resolve(testRoot, 'dist', 'cmi5.xml'))).toBe(true);
    expect(
      existsSync(
        resolve(testRoot, 'exports', `test-course-1.0.0-cmi5-${STAMP}.zip`),
      ),
    ).toBe(true);

    const xml = readFileSync(resolve(testRoot, 'dist', 'cmi5.xml'), 'utf-8');
    expect(xml).toContain('masteryScore="0.8"');
  });

  it.each([
    ['My Amazing Course!', '3.2.1', 'my-amazing-course-3.2.1'],
    ['Café Straße', '1.0.0', 'cafe-strasse-1.0.0'],
    ['½ Course', '1.0.0', 'course-1.0.0'],
    ['™ Course', '1.0.0', 'course-1.0.0'],
    ['Paŀla', '1.0.0', 'palla-1.0.0'],
  ])(
    'names the zip of %s %s %s-<standard>-<timestamp>.zip',
    async (title, version, name) => {
      await runExport(
        testRoot,
        createDistDir(testRoot),
        mergeCourseConfig({ title, version }),
        STANDARDS.scorm12,
        true,
      );

      expect(
        existsSync(
          resolve(testRoot, 'exports', `${name}-scorm12-${STAMP}.zip`),
        ),
      ).toBe(true);
    },
  );

  it('writes the manifest into a custom outDir and zips it', async () => {
    const outDir = resolve(testRoot, 'build');
    mkdirSync(outDir);
    writeFileSync(resolve(outDir, 'index.html'), '<html></html>', 'utf-8');
    await runExport(
      testRoot,
      outDir,
      mergeCourseConfig({
        title: 'Test Course',
        version: '1.0.0',
      }),
      STANDARDS.scorm12,
      true,
    );

    const manifest = readFileSync(resolve(outDir, 'imsmanifest.xml'), 'utf-8');
    expect(manifest).toContain('<file href="index.html" />');
    expect(existsSync(resolve(testRoot, 'dist'))).toBe(false);
    expect(
      existsSync(
        resolve(testRoot, 'exports', `test-course-1.0.0-scorm12-${STAMP}.zip`),
      ),
    ).toBe(true);
  });

  it('keeps every earlier package, whatever its standard or time', async () => {
    const exportAs = (
      profile: typeof STANDARDS.scorm12 | typeof STANDARDS.cmi5,
    ) =>
      runExport(
        testRoot,
        createDistDir(testRoot),
        mergeCourseConfig({ title: 'Test Course', version: '1.0.0' }),
        profile,
        true,
      );
    seedExport('own.zip');
    await exportAs(STANDARDS.scorm12);
    await exportAs(STANDARDS.cmi5);
    vi.setSystemTime(new Date('2026-12-27T05:30:13Z'));
    await exportAs(STANDARDS.scorm12);

    expect(readdirSync(resolve(testRoot, 'exports')).sort()).toEqual([
      'own.zip',
      `test-course-1.0.0-cmi5-${STAMP}.zip`,
      `test-course-1.0.0-scorm12-${STAMP}.zip`,
      'test-course-1.0.0-scorm12-20261227T053013Z.zip',
    ]);
  });

  it('leaves zips outside exports/ alone', async () => {
    const own = ['test-course-0.9.0.zip', 'test-course-source.zip'];
    for (const f of own) writeFileSync(resolve(testRoot, f), 'own');
    await runExport(
      testRoot,
      createDistDir(testRoot),
      mergeCourseConfig({ title: 'Test Course', version: '1.0.0' }),
      STANDARDS.scorm12,
      true,
    );

    expect(readdirSync(testRoot).sort()).toEqual(['dist', 'exports', ...own]);
  });

  it.each(['2026/12/28', '1/../../x'])(
    'refuses version "%s", which would put the zip outside exports/',
    async (version) => {
      seedExport('test-course-0.9.0.zip');
      writeFileSync(resolve(testRoot, 'own.zip'), 'own');
      await expect(
        runExport(
          testRoot,
          createDistDir(testRoot),
          mergeCourseConfig({ title: 'Test Course', version }),
          STANDARDS.scorm12,
          true,
        ),
      ).rejects.toThrow(`"version" ("${version}") must not contain a slash`);

      expect(readdirSync(testRoot).sort()).toEqual([
        'dist',
        'exports',
        'own.zip',
      ]);
      expect(readdirSync(resolve(testRoot, 'exports'))).toEqual([
        'test-course-0.9.0.zip',
      ]);
    },
  );

  it('prints the path of the zip', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    await runExport(
      testRoot,
      createDistDir(testRoot),
      mergeCourseConfig({ title: 'Test Course', version: '1.0.0' }),
      STANDARDS.scorm12,
      true,
    );

    expect(log).toHaveBeenCalledWith(
      expect.stringContaining(
        ` exports/test-course-1.0.0-scorm12-${STAMP}.zip `,
      ),
    );
  });

  it('hashes a zip name over the file name limit', async () => {
    const suffix = `-1.0.0-scorm12-${STAMP}`;
    const longest = 'a'.repeat(255 - `${suffix}.zip`.length);
    for (const title of [longest, `${longest}a`]) {
      await runExport(
        testRoot,
        createDistDir(testRoot),
        mergeCourseConfig({ title, version: '1.0.0' }),
        STANDARDS.scorm12,
        true,
      );
    }

    const zips = readdirSync(resolve(testRoot, 'exports'));
    expect(zips).toHaveLength(2);
    expect(zips).toContain(`${longest}${suffix}.zip`);
    expect(zips).toContainEqual(expect.stringMatching(/^[0-9a-f]{64}\.zip$/));
  });

  // Root and Windows read a file whatever its mode, so the zip would not fail.
  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)(
    'leaves only the earlier zip when the zip fails',
    async () => {
      const oldZip = seedExport('test-course-1.0.0.zip');
      const distDir = createDistDir(testRoot);
      writeFileSync(resolve(distDir, 'video.mp4'), '');
      chmodSync(resolve(distDir, 'video.mp4'), 0);

      await expect(
        runExport(
          testRoot,
          distDir,
          mergeCourseConfig({ title: 'Test Course', version: '1.0.0' }),
          STANDARDS.scorm12,
          true,
        ),
      ).rejects.toThrow('EACCES');
      expect(readFileSync(oldZip, 'utf-8')).toBe('old');
      expect(readdirSync(resolve(testRoot, 'exports'))).toEqual([
        'test-course-1.0.0.zip',
      ]);
    },
  );

  it('keeps older zips when the new zip cannot be moved into place', async () => {
    const oldZip = seedExport('test-course-0.9.0.zip');
    mkdirSync(
      resolve(
        testRoot,
        'exports',
        `test-course-1.0.0-scorm12-${STAMP}.zip`,
        'blocker',
      ),
      {
        recursive: true,
      },
    );

    await expect(
      runExport(
        testRoot,
        createDistDir(testRoot),
        mergeCourseConfig({ title: 'Test Course', version: '1.0.0' }),
        STANDARDS.scorm12,
        true,
      ),
    ).rejects.toThrow();
    expect(readFileSync(oldZip, 'utf-8')).toBe('old');
    expect(readdirSync(resolve(testRoot, 'exports')).sort()).toEqual([
      'test-course-0.9.0.zip',
      `test-course-1.0.0-scorm12-${STAMP}.zip`,
    ]);
  });
});

describe('pass mark follows success.from, not completion.mode', () => {
  const MARK = { scorm12: 'masteryscore', scorm2004: 'minNormalizedMeasure' };

  const cases: [
    'scorm12' | 'scorm2004',
    string,
    Parameters<typeof mergeCourseConfig>[0],
  ][] = [
    ['scorm12', 'percentage mode', { completion: { mode: 'percentage' } }],
    ['scorm2004', 'percentage mode', { completion: { mode: 'percentage' } }],
    [
      'scorm12',
      'quiz mode with a non-quiz verdict',
      { completion: { mode: 'quiz' }, success: { from: 'none' } },
    ],
    [
      'scorm2004',
      'quiz mode with a non-quiz verdict',
      { completion: { mode: 'quiz' }, success: { from: 'none' } },
    ],
  ];

  it.each(cases)('%s declares none under %s', (standard, _shape, config) => {
    const xml = scormXml(standard, {
      title: 'Test',
      scoring: { passingScore: 80 },
      ...config,
    });
    expect(xml).not.toContain(MARK[standard]);
  });
});
