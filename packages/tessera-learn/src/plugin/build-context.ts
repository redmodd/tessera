import type { ResolvedConfig } from 'vite';
import { existsSync, lstatSync, readlinkSync, realpathSync } from 'node:fs';
import {
  basename,
  dirname,
  isAbsolute,
  join,
  relative,
  resolve,
  sep,
} from 'node:path';
import {
  readCourseConfig,
  resolveConfigRead,
  type ResolvedConfigRead,
} from './manifest.js';
import { EXPORTS_DIR } from './export.js';
import { relativePath } from './relative-path.js';
import type { StandardId, StandardProfile } from '../runtime/standards.js';
import type { Manifest } from '../runtime/types.js';
import {
  readValidatedSources,
  reportValidationIssues,
  validateProject,
} from './validation.js';
import type { Diagnostic, Diagnostics } from './validation/diagnostics.js';

export type ValidatedConfig = ResolvedConfigRead & {
  ok: true;
  profile: StandardProfile;
};

export interface ContextPluginApi {
  validatedConfig(): ValidatedConfig;
  manifest(): Manifest;
}

export function isInside(parent: string, child: string): boolean {
  const rel = relative(parent, child);
  return rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

// Also follows a link whose target does not exist yet.
function realPath(path: string): string {
  if (existsSync(path)) return realpathSync.native(path);
  const parent = dirname(path);
  if (parent === path) return path;
  const real = join(realPath(parent), basename(path));
  const isLink = lstatSync(real, { throwIfNoEntry: false })?.isSymbolicLink();
  return isLink ? realPath(resolve(dirname(real), readlinkSync(real))) : real;
}

function containsExportsDir(dir: string, projectRoot: string): boolean {
  // On a case-insensitive disk, `Exports` is the same folder.
  return isInside(
    realPath(dir).toLowerCase(),
    realPath(resolve(projectRoot, EXPORTS_DIR)).toLowerCase(),
  );
}

// Svelte's onwarn filename is relative to process.cwd() (Svelte's default
// rootDir) when the file sits under it, and absolute otherwise; Rollup log ids
// are absolute. Return the project-relative path for a real author file, or
// null to skip framework, node_modules and virtual modules. Tier 0 owns the
// framework's own warnings.
export function projectFileRel(
  filename: string | undefined,
  projectRoot: string,
): string | null {
  if (!filename || filename.startsWith('\0')) return null;
  const abs = resolve(filename);
  if (!isInside(projectRoot, abs)) return null;
  if (filename.startsWith('virtual:') && !existsSync(abs)) return null;
  const rel = relativePath(projectRoot, abs);
  return rel.split('/').includes('node_modules') ? null : rel;
}

export class BuildContext {
  root = '';
  outDir = '';
  isBuild = false;
  manifest: Manifest | null = null;
  // Tier-1a state shared between the svelte() onwarn handler and the sibling
  // gate plugin. onwarn fires during transform (after the Tier-1b buildStart
  // gate), so a11y warnings are collected here and flushed/gated at buildEnd.
  a11yWarnings: Diagnostic[] = [];
  #validatedConfig: ValidatedConfig | null = null;
  #validatedSources: Map<string, string> | null = null;

  constructor(
    readonly standardOverride?: StandardId,
    readonly audit = false,
  ) {}

  configure(config: ResolvedConfig): void {
    this.root = config.root;
    this.outDir = resolve(config.root, config.build.outDir);
    this.isBuild = config.command === 'build';
    if (this.isBuild && isInside(this.outDir, this.root)) {
      throw new Error(
        `build.outDir (${this.outDir}) must not be or contain the project root.`,
      );
    }
    // The build would empty the folder, then write the zip into what it packages.
    if (this.isBuild && containsExportsDir(this.outDir, this.root)) {
      throw new Error(
        `build.outDir (${this.outDir}) must not be or contain the course's ${EXPORTS_DIR} folder, which holds the exported zips.`,
      );
    }
  }

  validate(): Diagnostics {
    this.#validatedConfig = null;
    this.#validatedSources = null;
    // Read ahead of the validation, so a save between the two reads shows as a change.
    const sources = this.isBuild ? readValidatedSources(this.root) : null;
    const read = readCourseConfig(this.root);
    const result = validateProject(this.root, this.standardOverride, read);
    reportValidationIssues(result);
    if (result.errors.length > 0) {
      throw new Error(
        `Tessera validation failed with ${result.errors.length} error(s). Fix the errors above to continue.`,
      );
    }
    if (!this.isBuild) return result;
    const resolved = resolveConfigRead(read, this.standardOverride);
    const { profile } = resolved;
    if (!resolved.ok || !profile) {
      throw new Error(
        '[tessera] course.config.js passed validation without a readable config and export standard.',
      );
    }
    this.#validatedConfig = { ...resolved, profile };
    this.#validatedSources = sources;
    return result;
  }

  /** Throws when a source no longer holds what the build's validation read. */
  assertSourcesUnchanged(): void {
    const validated = this.#validatedSources;
    if (!validated) return;
    const current = readValidatedSources(this.root);
    const changed = [...new Set([...validated.keys(), ...current.keys()])]
      .filter((file) => validated.get(file) !== current.get(file))
      .sort();
    if (changed.length > 0) {
      throw new Error(
        `Tessera: ${changed.length} file(s) changed during the build, after validation: ${changed.join(', ')}. Run the build again. If it fails every time, a plugin is saving a source after validation: move that save into its buildStart hook.`,
      );
    }
  }

  validatedConfig(): ValidatedConfig {
    if (!this.#validatedConfig) {
      throw new Error(
        '[tessera] course.config.js has no validated snapshot. A build keeps one once its validation passes.',
      );
    }
    return this.#validatedConfig;
  }

  builtManifest(): Manifest {
    if (!this.manifest) {
      throw new Error('[tessera] the build generated no page manifest.');
    }
    return this.manifest;
  }

  readConfig(): ResolvedConfigRead {
    return this.isBuild
      ? this.validatedConfig()
      : resolveConfigRead(readCourseConfig(this.root), this.standardOverride);
  }
}
