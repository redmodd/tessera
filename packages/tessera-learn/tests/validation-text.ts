import { validateCourse as validate } from '../src/plugin/validation.js';
import { formatDiagnostic } from '../src/plugin/validation/diagnostics.js';

/** `validateCourse`, with each diagnostic as the text it prints. */
export function validateCourse(...args: Parameters<typeof validate>) {
  const { errors, warnings, infos } = validate(...args);
  return {
    errors: errors.map(formatDiagnostic),
    warnings: warnings.map(formatDiagnostic),
    infos: infos.map(formatDiagnostic),
  };
}
