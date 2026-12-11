import JSON5 from 'json5';
import { isNonBlankString, oneOf } from '../../runtime/types.js';

export interface Diagnostic {
  /** The a11y rule `a11y.ignore` and `a11y.level` match. Other diagnostics have none. */
  id?: string;
  /** The source file or folder it was raised for. One about the course as a whole has none. */
  source?: string;
  message: string;
}

export interface ValidationResult {
  errors: Diagnostic[];
  warnings: Diagnostic[];
  infos?: Diagnostic[];
}

/** The text a diagnostic prints as: `[id] source: message`. */
export function formatDiagnostic({ id, source, message }: Diagnostic): string {
  const tag = id === undefined ? '' : `[${id}] `;
  const subject = source === undefined ? '' : `${source}: `;
  return `${tag}${subject}${message}`;
}

/** Collects diagnostics so checkers thread one argument, not three. */
export class Diagnostics implements ValidationResult {
  errors: Diagnostic[] = [];
  warnings: Diagnostic[] = [];
  infos: Diagnostic[] = [];
  /** Set when the config, the runtime file or the export standard could not be read, so a check on any source may have been skipped. */
  partial = false;
  /** Set when a page could not be parsed, so the checks on the course as a whole skipped what needs every page. */
  courseChecksSkipped = false;
  #source: string | undefined;

  error(message: string, id?: string): void {
    this.errors.push({ id, source: this.#source, message });
  }
  warn(message: string, id?: string): void {
    this.warnings.push({ id, source: this.#source, message });
  }
  info(message: string): void {
    this.infos.push({ source: this.#source, message });
  }

  /**
   * Run the checks of one source file or folder, so what they raise is known
   * to be about it.
   */
  within<T>(source: string, check: () => T): T {
    const outer = this.#source;
    this.#source = source;
    try {
      return check();
    } finally {
      this.#source = outer;
    }
  }

  /**
   * Whether a warning or note an earlier run raised for `source` may still
   * stand though this run did not repeat it. An error on a source can end
   * its checks early.
   */
  mayStand(source: string | undefined): boolean {
    if (this.partial) return true;
    return source === undefined
      ? this.courseChecksSkipped
      : this.errors.some((error) => error.source === source);
  }
}

export function describeType(raw: unknown): string {
  return raw === null ? 'null' : Array.isArray(raw) ? 'array' : typeof raw;
}

const OR_LIST = new Intl.ListFormat('en', { type: 'disjunction' });

export function quoteList(values: readonly string[]): string {
  return OR_LIST.format(values.map((v) => JSON.stringify(v)));
}

export function formatValue(value: unknown): string {
  return JSON5.stringify(value, { quote: '"' }) ?? String(value);
}

export function oneOfError(
  field: string,
  values: readonly string[],
  value: unknown,
  note = '',
): string {
  return `${field} must be ${quoteList(values)}${note}, got ${formatValue(value)}`;
}

export function checkOneOf(
  field: string,
  values: readonly string[],
  value: unknown,
  d: Diagnostics,
): void {
  if (value !== undefined && !oneOf(values, value)) {
    d.error(oneOfError(field, values, value));
  }
}

export function checkTitle(
  field: string,
  value: unknown,
  d: Diagnostics,
  missing = `missing required ${field} field`,
): void {
  if (isNonBlankString(value)) return;
  if (value === undefined) d.error(missing);
  else if (typeof value === 'string') d.error(`${field} is empty`);
  else d.error(`${field} must be a string, got ${describeType(value)}`);
}
