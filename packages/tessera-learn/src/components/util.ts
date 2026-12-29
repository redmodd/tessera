/** Matching pair badge colors, cycled by pair index. Each carries a white number. */
export const MATCH_PAIR_COLORS = [
  '#2563eb',
  '#9333ea',
  '#0e7490',
  '#c2410c',
  '#4f46e5',
  '#0f766e',
  '#be185d',
  '#7c3aed',
  '#0369a1',
  '#a16207',
] as const;

/**
 * A saved answer's index into `list`. Throws when the question was edited
 * since and no longer has it, so the answer is left out rather than misplaced.
 */
export function savedIndex(value: unknown, list: readonly unknown[]): number {
  if (typeof value !== 'string' || !/^\d+$/.test(value) || !(value in list))
    throw new RangeError('the saved answer points past this question');
  return Number(value);
}

/**
 * A built-in's options as index ids (SCORM 1.2 encodes one character each)
 * with the text each shows. Authors can pass numbers, which render as text.
 */
export function indexOptions(
  texts: readonly unknown[],
): Array<{ id: string; text: string }> {
  return texts.map((text, i) => ({ id: String(i), text: String(text ?? '') }));
}

/**
 * Roving-focus target for item `i` of `length`: `step` maps arrow keys to a
 * wrapping offset, plus Home and End. Undefined for other keys or modifiers.
 */
export function rovingIndex(
  e: KeyboardEvent,
  i: number,
  length: number,
  step: Partial<Record<string, number>>,
): number | undefined {
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return undefined;
  const offset = step[e.key];
  if (offset !== undefined) return (i + offset + length) % length;
  if (e.key === 'Home') return 0;
  if (e.key === 'End') return length - 1;
  return undefined;
}
