// An import can't load it: it only declares globals, and has no JavaScript.
// eslint-disable-next-line @typescript-eslint/triple-slash-reference
/// <reference path="./virtual.d.ts" />
// ---- Components ----
// `DefaultLayout` is included via the wildcard re-export.
export * from './components/index.js';

// ---- Hooks ----
export {
  useQuestion,
  useQuiz,
  useNavigation,
  useProgress,
  useCompletion,
  usePersistence,
  useCourse,
} from './runtime/hooks.svelte.js';
export { resolveAsset } from './components/util.js';

// ---- Access ----
export {
  freeAccess,
  sequentialAccess,
  resolveAccess,
} from './runtime/access.js';
export type { AccessFn, AccessContext } from './runtime/access.js';

// ---- xAPI ----
export { useXAPI } from './runtime/xapi/registry.js';
export type { XAPIClient } from './runtime/xapi/client.js';
export type {
  XAPIAgent,
  XAPIVerb,
  XAPIObject,
  XAPIContext,
  XAPIResult,
  PartialStatement,
  Statement,
  DestinationOutcome,
  SendStatementResult,
  SendStatementOptions,
} from './runtime/xapi/types.js';

// ---- Types ----
export type { Interaction, InteractionOption } from './runtime/interaction.js';
export { isCorrect } from './runtime/interaction.js';
export type {
  UseQuestionOptions,
  UseQuestionHandle,
  UseQuizHandle,
  Question,
} from './runtime/hooks.svelte.js';
export type {
  XAPIConfig,
  XAPIExplicitConfig,
  XAPILMSConfig,
  XAPIDestinationHooks,
  CourseConfig,
  CourseRuntime,
} from './runtime/types.js';
