import {
  createReadStream,
  existsSync,
  readdirSync,
  realpathSync,
  renameSync,
  statSync,
  writeFileSync,
  unlinkSync,
} from 'node:fs';
import { rm, stat, writeFile } from 'node:fs/promises';
import { relative, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { Zip, ZipDeflate } from 'fflate';
import {
  courseIdentity,
  resolveSuccess,
  type CourseConfig,
} from '../runtime/types.js';
import {
  XAPI_COURSE_TYPE,
  type LMSStandard,
  type StandardProfile,
} from '../runtime/standards.js';
import { formatReal107, toScaled } from '../runtime/adapters/format.js';
import { latin } from '../runtime/interaction-format.js';

function slugify(text: string): string {
  return text
    .normalize('NFC')
    .replace(/\P{M}\p{M}*|\p{M}+/gsu, (c) => {
      if (/^\p{S}/u.test(c)) return '';
      const plain = latin(c);
      // ŀ spells as l· and ŉ as ʼn: keep the Latin letter, drop the rest.
      if (/^\p{L}/u.test(c)) return plain.replace(/\W/g, '');
      return /^[\w\s-]*$/.test(plain) ? plain : '';
    })
    .toLowerCase()
    .replace(/[\s_-]+/g, '-')
    .replace(/^-|-$/g, '');
}

// ---------- Types ----------

type ExportConfig = Pick<
  CourseConfig,
  'title' | 'id' | 'description' | 'version' | 'scoring' | 'language'
> &
  Partial<Pick<CourseConfig, 'completion' | 'success'>>;

// ---------- Helpers ----------

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Recursively collect all file paths relative to a directory.
 */
function collectFiles(
  dir: string,
  base: string = '',
  parents = new Set<string>(),
): string[] {
  const files: string[] = [];
  if (!existsSync(dir)) return files;
  // A symlink back to a parent folder would recurse forever.
  const real = realpathSync(dir);
  if (parents.has(real)) return files;
  parents.add(real);

  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const relPath = base ? `${base}/${entry.name}` : entry.name;
    // Dirent is lstat-based; stat symlinks so a symlinked dir still recurses.
    const isDir = entry.isSymbolicLink()
      ? statSync(resolve(dir, entry.name)).isDirectory()
      : entry.isDirectory();
    if (isDir) {
      files.push(...collectFiles(resolve(dir, entry.name), relPath, parents));
    } else {
      files.push(relPath);
    }
  }
  parents.delete(real);
  return files;
}

/**
 * Derive a stable URN IRI from a seed string. cmi5 §13.1 / xs:anyURI
 * require course / AU ids to be IRIs — bare hex or UUID-shaped strings
 * (without correct version/variant bits) aren't conformant URNs and may
 * be rejected by strict LMS importers.
 *
 * Hash the seed so the id survives rebuilds, then format as
 * `urn:tessera:<kind>:<hex>`. The same seed always produces the same
 * IRI, so existing LRS records are not orphaned by re-export.
 */
function stableUrn(kind: 'course' | 'au', seed: string): string {
  const h = createHash('sha256').update(seed).digest('hex');
  // 32 hex chars (128 bits of entropy) is plenty; trim to keep ids short.
  return `urn:tessera:${kind}:${h.slice(0, 32)}`;
}

// AU activity id, derived from the course id so re-exports don't orphan LRS
// records. Shared by the cmi5 and tincan manifests.
function auIdFor(config: ExportConfig): string {
  const id = courseIdentity(config);
  return stableUrn('au', id ? `${id}#au` : 'tessera-au');
}

// An LMS handed a threshold judges the score itself, on its own schedule, and
// reaches a verdict of its own. That only agrees with the runtime when passing
// is what completes the course and a quiz is what judges it.
function declaresPassMark(config: ExportConfig): boolean {
  return (
    config.completion?.mode === 'quiz' && resolveSuccess(config).from === 'quiz'
  );
}

function guaranteesVerdict(
  config: ExportConfig,
  hasRequiredGradedPage: boolean,
): boolean {
  const { from } = resolveSuccess(config);
  return from === 'fixed' || (from === 'quiz' && hasRequiredGradedPage);
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// ---------- Manifest Generators ----------

/** Per-version XML differences in imsmanifest.xml between SCORM 1.2 and 2004. */
interface ScormManifestDialect {
  rootNs: string;
  xmlns: { adlcp: string } & Record<string, string>;
  schemaversion: string;
  /** Attribute name on <resource>: SCORM 1.2 uses lowercase, 2004 uses camelCase. */
  scormTypeAttr: 'scormtype' | 'scormType';
  /** Whitespace-separated namespace+XSD pairs for xsi:schemaLocation. */
  schemaLocation: string;
  /** Markup after the item's title; `passingScore` is null when the package declares no pass mark. */
  itemData(passingScore: number | null): string;
}

function generateScormManifest(
  dialect: ScormManifestDialect,
  config: ExportConfig,
  outDir: string,
): string {
  const title = escapeXml(config.title);
  const files = collectFiles(outDir);
  const fileElements = files
    .map((f) => `      <file href="${escapeXml(f)}" />`)
    .join('\n');
  const xmlns = Object.entries(dialect.xmlns)
    .map(([prefix, uri]) => `\n  xmlns:${prefix}="${uri}"`)
    .join('');
  const itemData = dialect.itemData(
    declaresPassMark(config) ? config.scoring.passingScore : null,
  );

  return `<?xml version="1.0" encoding="UTF-8"?>
<manifest identifier="tessera-course" version="1.0"
  xmlns="${dialect.rootNs}"${xmlns}
  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
  xsi:schemaLocation="${dialect.schemaLocation}">
  <metadata>
    <schema>ADL SCORM</schema>
    <schemaversion>${dialect.schemaversion}</schemaversion>
  </metadata>
  <organizations default="org-1">
    <organization identifier="org-1">
      <title>${title}</title>
      <item identifier="item-1" identifierref="res-1">
        <title>${title}</title>${itemData && `\n        ${itemData}`}
      </item>
    </organization>
  </organizations>
  <resources>
    <resource identifier="res-1" type="webcontent" adlcp:${dialect.scormTypeAttr}="sco" href="index.html">
${fileElements}
    </resource>
  </resources>
</manifest>`;
}

export function generateCMI5Xml(
  config: ExportConfig,
  hasRequiredGradedPage: boolean,
): string {
  const title = escapeXml(config.title);
  const description = escapeXml(config.description || '');
  const lang = config.language;
  // Derive stable IDs from the course id so they survive rebuilds without
  // orphaning existing learner records in the LRS.
  const courseId = stableUrn(
    'course',
    courseIdentity(config) || 'tessera-course',
  );
  const auId = auIdFor(config);
  // cmi5 §10.2.4 caps masteryScore at 4 decimals; avoid float drift like 0.7000000000000001.
  const masteryAttr = declaresPassMark(config)
    ? ` masteryScore="${Number((config.scoring.passingScore / 100).toFixed(4))}"`
    : '';
  // cmi5 §13.1.4: `moveOn` decides which verb(s) the LMS treats as satisfying
  // the AU. Wherever the course is sure to send a verdict, that verdict can be
  // Failed and a failed learner should not receive credit. A course that may
  // send none has to satisfy on Completed alone, or nothing may ever satisfy
  // the AU.
  const moveOn = guaranteesVerdict(config, hasRequiredGradedPage)
    ? 'CompletedAndPassed'
    : 'Completed';

  return `<?xml version="1.0" encoding="UTF-8"?>
<courseStructure xmlns="https://w3id.org/xapi/profiles/cmi5/v1/CourseStructure.xsd">
  <course id="${courseId}">
    <title><langstring lang="${lang}">${title}</langstring></title>
    <description><langstring lang="${lang}">${description}</langstring></description>
  </course>
  <au id="${auId}" launchMethod="AnyWindow" moveOn="${moveOn}"${masteryAttr}>
    <title><langstring lang="${lang}">${title}</langstring></title>
    <description><langstring lang="${lang}">${description}</langstring></description>
    <url>index.html</url>
  </au>
</courseStructure>`;
}

export function generateTincanXml(config: ExportConfig): string {
  const title = escapeXml(config.title);
  const description = escapeXml(config.description || '');
  const lang = config.language;
  // Reuse the cmi5/SCORM stable-id scheme so re-exports don't orphan LRS records.
  const auId = auIdFor(config);
  // tincan.xml carries NO xAPI version — the version is set at runtime by the
  // adapter's X-Experience-API-Version header, not declared in the manifest.
  return `<?xml version="1.0" encoding="UTF-8"?>
<tincan xmlns="http://projecttincan.com/tincan.xsd">
  <activities>
    <activity id="${auId}" type="${XAPI_COURSE_TYPE}">
      <name lang="${lang}">${title}</name>
      <description lang="${lang}">${description}</description>
      <launch lang="${lang}">index.html</launch>
    </activity>
  </activities>
</tincan>`;
}

// ---------- ZIP Packaging ----------

// fflate writes no ZIP64 records and truncates larger values without an error.
// A field's max value tells readers to look for ZIP64, so stay one under it.
const ZIP_MAX_ENTRIES = 0xfffe;
const ZIP_MAX_BYTES = 0xfffffffe;

async function* zipChunks(dir: string): AsyncGenerator<Uint8Array> {
  const files = collectFiles(dir);
  if (files.length > ZIP_MAX_ENTRIES) {
    throw new Error(
      `The package has ${files.length} files, over the ZIP limit of ${ZIP_MAX_ENTRIES}.`,
    );
  }
  const tooBig = files.find(
    (file) => statSync(resolve(dir, file)).size > ZIP_MAX_BYTES,
  );
  if (tooBig) {
    throw new Error(
      `${tooBig} is over the ZIP limit of ${ZIP_MAX_BYTES} bytes.`,
    );
  }

  const ready: Uint8Array[] = [];
  let written = 0;
  const zip = new Zip((err, chunk) => {
    if (err) throw err;
    written += chunk.length;
    if (written > ZIP_MAX_BYTES) {
      throw new Error(
        `The package is over the ZIP limit of ${ZIP_MAX_BYTES} bytes.`,
      );
    }
    ready.push(chunk);
  });

  for (const file of files) {
    const entry = new ZipDeflate(file, { level: 9 });
    zip.add(entry);
    let read = 0;
    for await (const data of createReadStream(resolve(dir, file))) {
      // A symlinked asset can grow past the limit after the stat above.
      read += data.length;
      if (read > ZIP_MAX_BYTES) {
        throw new Error(
          `${file} is over the ZIP limit of ${ZIP_MAX_BYTES} bytes.`,
        );
      }
      entry.push(data);
      yield* ready.splice(0);
    }
    entry.push(new Uint8Array(0), true);
  }
  zip.end();
  yield* ready.splice(0);
}

export async function createZip(
  outDir: string,
  outputPath: string,
): Promise<number> {
  try {
    await writeFile(outputPath, zipChunks(outDir));
  } catch (err) {
    await rm(outputPath, { force: true }).catch(() => {});
    throw err;
  }
  return (await stat(outputPath)).size;
}

// ---------- Main Export ----------

/** Remove any previously built zips for this package to prevent accumulation. */
function cleanOldZips(projectRoot: string, slug: string, keep: string): void {
  try {
    for (const f of readdirSync(projectRoot)) {
      if (f !== keep && f.startsWith(`${slug}-`) && f.endsWith('.zip')) {
        try {
          unlinkSync(resolve(projectRoot, f));
        } catch {}
      }
    }
  } catch {}
}

type ManifestGenerator = (
  config: ExportConfig,
  outDir: string,
  hasRequiredGradedPage: boolean,
) => string;

const scormManifest =
  (dialect: ScormManifestDialect): ManifestGenerator =>
  (config, outDir) =>
    generateScormManifest(dialect, config, outDir);

/** Build-side half of each packaged standard: manifest generation and adapter codegen. */
export const LMS_BUILD: Record<
  LMSStandard,
  {
    manifestFile: string;
    generate: ManifestGenerator;
    adapter: string;
  }
> = {
  scorm12: {
    manifestFile: 'imsmanifest.xml',
    generate: scormManifest({
      rootNs: 'http://www.imsproject.org/xsd/imscp_rootv1p1p2',
      xmlns: { adlcp: 'http://www.adlnet.org/xsd/adlcp_rootv1p2' },
      schemaversion: '1.2',
      scormTypeAttr: 'scormtype',
      schemaLocation:
        'http://www.imsproject.org/xsd/imscp_rootv1p1p2 imscp_rootv1p1p2.xsd ' +
        'http://www.imsglobal.org/xsd/imsmd_rootv1p2p1 imsmd_rootv1p2p1.xsd ' +
        'http://www.adlnet.org/xsd/adlcp_rootv1p2 adlcp_rootv1p2.xsd',
      itemData: (score) =>
        score === null
          ? ''
          : `<adlcp:masteryscore>${formatReal107(score)}</adlcp:masteryscore>`,
    }),
    adapter: 'SCORM12Adapter',
  },
  scorm2004: {
    manifestFile: 'imsmanifest.xml',
    generate: scormManifest({
      rootNs: 'http://www.imsglobal.org/xsd/imscp_v1p1',
      xmlns: {
        adlcp: 'http://www.adlnet.org/xsd/adlcp_v1p3',
        imsss: 'http://www.imsglobal.org/xsd/imsss',
      },
      schemaversion: '2004 4th Edition',
      scormTypeAttr: 'scormType',
      schemaLocation:
        'http://www.imsglobal.org/xsd/imscp_v1p1 imscp_v1p1.xsd ' +
        'http://www.adlnet.org/xsd/adlcp_v1p3 adlcp_v1p3.xsd ' +
        'http://www.imsglobal.org/xsd/imsss imsss_v1p0.xsd',
      // Without deliveryControls an LMS marks an attempt that ends with no
      // reported completion or success as completed and passed.
      itemData: (score) => {
        const objectives =
          score === null
            ? ''
            : `
          <imsss:objectives>
            <imsss:primaryObjective objectiveID="primary" satisfiedByMeasure="true">
              <imsss:minNormalizedMeasure>${formatReal107(toScaled(score))}</imsss:minNormalizedMeasure>
            </imsss:primaryObjective>
          </imsss:objectives>`;
        return `<imsss:sequencing>${objectives}
          <imsss:deliveryControls completionSetByContent="true" objectiveSetByContent="true"/>
        </imsss:sequencing>`;
      },
    }),
    adapter: 'SCORM2004Adapter',
  },
  cmi5: {
    manifestFile: 'cmi5.xml',
    generate: (config, _outDir, hasRequiredGradedPage) =>
      generateCMI5Xml(config, hasRequiredGradedPage),
    adapter: 'CMI5Adapter',
  },
  xapi: {
    manifestFile: 'tincan.xml',
    generate: (config) => generateTincanXml(config),
    adapter: 'XAPIAdapter',
  },
};

/**
 * Run the export process after Vite build completes.
 * Writes manifest XML into the build output, then packages into ZIP if needed.
 */
export async function runExport(
  projectRoot: string,
  outDir: string,
  config: ExportConfig,
  profile: StandardProfile,
  hasRequiredGradedPage: boolean,
): Promise<void> {
  const slug = slugify(config.title) || 'tessera-course';
  const version = config.version || '1.0.0';
  const zipName = `${slug}-${version}.zip`;
  const zipPath = resolve(projectRoot, zipName);

  if (!profile.packaged) {
    const files = collectFiles(outDir);
    let totalSize = 0;
    for (const f of files) totalSize += statSync(resolve(outDir, f)).size;
    console.log(
      `✓ Web export: ${relative(projectRoot, outDir)}/ (${formatSize(totalSize)})`,
    );
    return;
  }

  const spec = LMS_BUILD[profile.id];

  writeFileSync(
    resolve(outDir, spec.manifestFile),
    spec.generate(config, outDir, hasRequiredGradedPage),
    'utf-8',
  );
  // A fixed name: the course title can make `${zipName}.partial` too long.
  const partialPath = resolve(projectRoot, '.tessera-export.partial.zip');
  const zipSize = await createZip(outDir, partialPath);
  renameSync(partialPath, zipPath);
  cleanOldZips(projectRoot, slug, zipName);
  console.log(`✓ ${profile.name} export: ${zipName} (${formatSize(zipSize)})`);
}
