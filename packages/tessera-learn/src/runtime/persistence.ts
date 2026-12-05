/**
 * Persistence API: the lifecycle statuses and saved course state that adapters exchange.
 */

import type { Verdict } from './types.js';

export type CompletionStatus = 'incomplete' | 'complete';
export type SuccessStatus = Verdict | 'unknown';
export type ExitMode = 'suspend' | 'normal';

/**
 * The JSON a size-limited adapter stores: ASCII, every other character a `\u`
 * escape. An LMS can accept non-ASCII text at its limit and store less of it
 * with no error: SCORM Cloud keeps 3072 bytes of a 4096-character save.
 */
export function savedJson(value: unknown): string {
  return JSON.stringify(value).replace(
    /[\u0080-\uffff]/g,
    (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );
}

/** Length of {@link savedJson}, the unit an adapter's `stateLimit` is counted in. */
export function jsonSize(value: unknown): number {
  return savedJson(value).length;
}

/** A standalone question's result in `GradedUnitState.q`, written without its trailing defaults. */
export type SavedQuestion = [
  score: number,
  weight: number,
  /**
   * 1 when graded, plus 2 when the response had no `correct` to judge it by,
   * or 4 when the verdict is not the one the score gives (correct under 100,
   * incorrect at 100), which takes a custom `score()`, plus 8 when graded
   * and scored under 100 with no retries left, plus 16 (with 2) when there
   * was no `score()` either, so the page score leaves it out.
   */
  flags: number,
  retries?: number,
  response?: unknown,
];

const savedUnits = (state: SavedState) => Object.values(state.g ?? {});

/** Answers `state` keeps: quiz responses, and standalone questions saved with their `response`. */
export function savedAnswerCount(state: SavedState): number {
  return savedUnits(state).reduce(
    (n, unit) =>
      n +
      Object.keys(unit.r ?? {}).length +
      Object.values(unit.q ?? {}).filter(
        (q) => Array.isArray(q) && q.length > 4,
      ).length,
    0,
  );
}

/** Quiz draws not yet submitted that `state` keeps. */
export function savedDrawCount(state: SavedState): number {
  return savedUnits(state).filter((unit) => unit.d).length;
}

/** One page's entry in `SavedState.g`. */
export interface GradedUnitState {
  /** Best quiz score across attempts */
  s?: number;
  /** Submitted quiz attempts, omitted when 1 */
  a?: number;
  /**
   * Standalone question results: questionId → score 0-100 for a graded
   * question of weight 1 whose score gives its verdict, with no retries or
   * response saved, else a {@link SavedQuestion}.
   */
  q?: Record<string, number | SavedQuestion>;
  /** 1 when the best quiz attempt had no question with a `correct` to score */
  u?: 1;
  /** Quiz responses from the best attempt, questionId → response, omitted when they don't fit */
  r?: Record<string, unknown>;
  /** The best quiz attempt's question ids in order under `draw` or `shuffle`, saved only with `r` and only when `r`'s keys don't list them in order */
  o?: readonly string[];
  /** The quiz's drawn attempt not yet submitted, under `draw` or `shuffle` */
  d?: readonly string[];
  /** Graded standalone questions on the page not yet answered, omitted when none */
  w?: string[];
}

/**
 * Compact serialization format for course state.
 * Single-letter keys to minimize storage footprint (SCORM 1.2 suspend_data is 4KB).
 */
export interface SavedState {
  /** Bookmark — current page index */
  b: number;
  /** Visited — array of page indices */
  v: number[];
  /**
   * Graded units — pageIndex (as string key) to that page's score state.
   * Every sub-key is omitted when it carries nothing, and an attempt count of
   * 1 is assumed on restore, so a plain quiz page costs `"3":{"s":80}`.
   */
  g?: Record<string, GradedUnitState>;
  /** Duration — accumulated seconds */
  d: number;
  /** Chunk progress — pageIndex (as string key) to highest revealed chunk index */
  c?: Record<string, number>;
  /** User-scoped state written via `usePersistence(key)`, keyed by caller. */
  u?: Record<string, unknown>;
  /** Manual completion latch. 1 if the learner triggered manual completion. Absent otherwise. */
  m?: 1;
  /** Graded score latch. 1 once the course score and verdict were first reported. Absent otherwise. */
  s?: 1;
  /** Completion latch. 1 once the course reached complete. Absent otherwise. */
  k?: 1;
  /** Pass latch. The best course score since the course reported passed. Absent until then. */
  p?: number;
  /** Structure fingerprint (FNV-1a over ordered page slugs) at save time.
   * On resume, anything but an exact match discards the blob. */
  f?: string;
}
