/**
 * Resolve a `$assets/foo` URL to a document-relative path so the asset works
 * under any deployment root (dev server, static hosts, LMS subpaths, file://).
 * Pass-through for absolute or external URLs.
 *
 * Shared by Image / Audio / Video and any custom component that wants the
 * same alias semantics.
 */
export function resolveAsset(src: string): string {
  if (!src) return src;
  return src.startsWith('$assets/')
    ? src.replace('$assets/', './assets/')
    : src;
}

/** FillInTheBlank's accepted answers: trimmed, blanks dropped. */
export function fillInAnswers(answers: string | string[]): string[] {
  return (Array.isArray(answers) ? answers : [answers])
    .map((a) => a.trim())
    .filter((a) => a !== '');
}

/** Fisher-Yates shuffle returning a fresh array. */
export function shuffle<T>(arr: readonly T[]): T[] {
  const result = arr.slice();
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
