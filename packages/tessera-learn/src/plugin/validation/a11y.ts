import type { CourseConfigRead } from '../manifest.js';
import {
  A11Y_LEVELS,
  A11Y_STANDARDS,
  isRecord,
  oneOf,
  type A11yConfig,
} from '../../runtime/types.js';
import type { Diagnostic, Diagnostics } from './diagnostics.js';

/** Tier-1b rule IDs. `a11y.ignore` matches these literally. */
export const A11Y_IDS = {
  imageAlt: 'tessera/image-alt',
  mediaTitle: 'tessera/media-title',
  mediaTranscript: 'tessera/media-transcript',
  mediaCaptions: 'tessera/media-captions',
  questionLabel: 'tessera/question-label',
  headingOrder: 'tessera/heading-order',
} as const;

/** Promotable by `a11y.level: 'error'`; the rest are hard contract errors. */
const PROMOTABLE_A11Y_IDS = new Set<string>([
  A11Y_IDS.mediaTranscript,
  A11Y_IDS.mediaCaptions,
  A11Y_IDS.questionLabel,
  A11Y_IDS.headingOrder,
]);

/** True when a diagnostic's rule ID is in the ignore set. */
export function isIgnored(
  { id }: Diagnostic,
  ignore: ReadonlySet<string>,
): boolean {
  return id !== undefined && ignore.has(id);
}

export type A11ySettings = Required<A11yConfig>;

/** Normalize the raw `a11y` config to defaults, ignoring malformed pieces. */
export function normalizeA11y(raw: unknown): A11ySettings {
  const a11y = isRecord(raw) ? raw : {};
  const level = oneOf(A11Y_LEVELS, a11y.level) ? a11y.level : 'warn';
  const standard = oneOf(A11Y_STANDARDS, a11y.standard)
    ? a11y.standard
    : 'wcag2aa';
  const ignore = Array.isArray(a11y.ignore)
    ? a11y.ignore.filter((x): x is string => typeof x === 'string')
    : [];
  return { level, standard, ignore };
}

export function a11ySettingsFrom(read: CourseConfigRead): A11ySettings {
  return normalizeA11y(read.ok ? read.config.a11y : undefined);
}

/** Drop every a11y diagnostic: with the config unreadable, nothing says which ones it ignores or promotes. */
export function dropA11yDiagnostics(d: Diagnostics): void {
  const notA11y = ({ id }: Diagnostic) => id === undefined;
  d.errors = d.errors.filter(notA11y);
  d.warnings = d.warnings.filter(notA11y);
}

/**
 * Apply `a11y.ignore` (drop the rules it names) and `a11y.level` (promote the
 * promotable a11y warnings to errors) to a result in place. `ignore` suppresses
 * at any severity, including hard contract errors; `level` only re-rates.
 */
export function applyA11ySettings(
  d: Diagnostics,
  settings: A11ySettings,
): void {
  if (settings.ignore.length > 0) {
    const ignored = new Set(settings.ignore);
    const keep = (diagnostic: Diagnostic) => !isIgnored(diagnostic, ignored);
    d.errors = d.errors.filter(keep);
    d.warnings = d.warnings.filter(keep);
  }
  if (settings.level === 'error') {
    const remaining: Diagnostic[] = [];
    for (const warning of d.warnings) {
      if (warning.id !== undefined && PROMOTABLE_A11Y_IDS.has(warning.id)) {
        d.errors.push(warning);
      } else {
        remaining.push(warning);
      }
    }
    d.warnings = remaining;
  }
}
