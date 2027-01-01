# Hooks Reference

Part of the Tessera authoring guide. [`AGENTS.md`](../AGENTS.md) holds the rules that apply to every task: read it first.

Seven hooks plus two helpers. Each hook is synchronous and must be called during component setup inside a Tessera course. The built-in components track, score and save through these hooks and `QuestionReview`, so anything a built-in does, a custom component can do too. The eighth hook, `useXAPI()`, can be called anywhere and sends your own xAPI statements: see [Custom xAPI statements](xapi.md).

```js
import {
  useQuestion,
  useQuiz,
  useNavigation,
  useProgress,
  useCompletion,
  usePersistence,
  useCourse,
  isCorrect,
  resolveAsset,
} from 'tessera-learn';
import type { Interaction } from 'tessera-learn';
```

## The `Question` model

`useQuiz()` and `useQuestion()` share the same per-question object: a shell iterates `quiz.questions`, a widget gets its `Question` from `useQuestion()`. No indexes, no `getContext`.

```ts
interface Question {
  readonly id: string;
  readonly submitted: boolean;
  readonly correct: boolean | null; // null while answering, for a question with no `correct`, and on a quiz restored without its answers (see `useQuiz().restored`)
  readonly answer: unknown;
  readonly answerComplete: boolean; // is the answer whole enough to submit? false at 2 of 5 pairs matched
  readonly feedbackVisible: boolean;
  readonly locked: boolean; // input read-only: submitted OR feedbackVisible OR isLockedCorrect
  readonly isLockedCorrect: boolean; // quiz: retry policy preserved this as already-correct. standalone: submitted scoring 100 (not one with no `correct` and no `score()`), no retry
  readonly render: unknown; // snippet the widget registered; shell calls {@render q.render()}
  readonly inAttempt: boolean; // in the quiz's current attempt (see `draw`); always true standalone
  setAnswer(answer: unknown): void; // no-op while locked
  commit(): void; // report this answer to the LMS now, no-op until answerComplete. Idempotent. The shell calls it once the answer is final.
}
```

Gate input on `q.locked`. In a quiz, branch on `q.isLockedCorrect` only to render the "already correct" banner.

A widget that builds its answer incrementally (matching, ordering, multi-select) must pass `complete` to `useQuestion()`. Without it the shell treats the first `setAnswer()` as a finished answer and offers to submit half of one. Read `q.answer` or other reactive state inside it (`q.answer.length === pairs.length`), or the shell's button gating never updates.

`Interaction` uses SCORM 2004 vocabulary. Omit `correct` to skip auto-judging: `useQuestion` reports `null` correctness, the LMS records no result, `q.correct` stays `null` and `QuestionReview` shows a neutral `Submitted` result.

- **Score:** the question is left out of the page score, in a quiz and standalone alike, unless a standalone one passes `score()`. A quiz with no `correct` on any question, or a graded standalone page whose graded questions have no `correct` and no `score()`, scores 100, and `useProgress().pageUnscored()` is `true` for it, so show no score. Leave `graded` off on such a quiz or page (the default), or every learner adds a 100 to the course score. Either logs a dev warning.
- **In a quiz:** the built-in `<Quiz>`'s correct count leaves it out, and an `incorrect-only` retry keeps its answer, still editable. With no `correct` on any question, `useQuiz().scored` is `false` and the built-in `<Quiz>` shows no score.
- **Standalone:** a submitted answer offers no Try again. Pass `score()` to score it yourself instead.

```ts
type Interaction =
  | {
      type: 'choice';
      response: string[];
      correct?: string[];
      options?: InteractionOption[];
    }
  | {
      type: 'sequencing';
      response: string[]; // ordered ids
      correct?: string[];
      options?: InteractionOption[];
    }
  | { type: 'true-false'; response: boolean; correct?: boolean }
  | {
      type: 'fill-in' | 'long-fill-in';
      response: string;
      correct?: string[]; // accepted answers
      caseMatters?: boolean;
    }
  | {
      type: 'matching';
      response: [string, string][];
      correct?: [string, string][];
      optionPairs?: { left: InteractionOption[]; right: InteractionOption[] };
    }
  | {
      type: 'numeric';
      response: number;
      correct?: { min?: number; max?: number };
    }
  | {
      type: 'likert';
      response: string;
      correct?: string;
      options?: InteractionOption[]; // the scale
    }
  | { type: 'other'; response: string; correct?: string }
  | {
      type: 'performance';
      response: [string, string | number][]; // [stepId, value]
      correct?: [string, string | number][];
      options?: InteractionOption[]; // the steps
    };

type InteractionOption = string | { id: string; text: string }; // an id, or an id and the text shown
```

Give each option its text (`{ id: '0', text: 'Paris' }`) so LMS and LRS reports show it. cmi5 and xAPI send the text as the Answered statement's interaction components (`choices`, `scale`, `source`/`target`, `steps`); responses and correct patterns keep the ids. Each list needs distinct ids: Tessera leaves out a list whose ids repeat, with a console warning. SCORM 2004 records a `choice`, `sequencing` or `matching` option that has text as its 1-based position and text, in place of its id (`3.Paris_France`, `1.Cats[.]2.Mammals`). As Moodle requires, the text keeps only Latin letters and digits: letters lose their accents and strokes (`Très` → `Tres`, `Straße` → `Strasse`, `Ŋ` → `N`), and other characters, including letters with no plain form such as `ə`, become `_`. An option whose id repeats keeps its id. So does an option whose text has no Latin letter or digit, if its id is Latin letters, digits and `_` with at least one letter (`tokyo`). Any other id records as its position and `_` (`2._`): a bare number reads as a position, and Moodle rejects other characters. Rewording an option changes what the LMS records, so answers from before and after the edit report as different answers. SCORM 1.2 has no room for option text. Likert and performance text reaches cmi5 and xAPI reports only.

For `choice` / `sequencing` / `matching`, always pass the full option list via `options` (or `optionPairs` for matching), even when the ids are indexes like `'0'`, in the order you wrote it, not a shuffled display order: SCORM 1.2 records each option's position in it, and SCORM 2004 the position of each option with text, so a shuffled list records the same answer differently for each learner. cmi5 and xAPI record the ids, and SCORM 2004 the ids of options without text (see below); SCORM 1.2 accepts only one-character ids, so it records each id as its position in `options` (`0`-`9`, then `a`-`z`: up to 36 options). On SCORM 1.2:

- An id missing from `options`, or past option 36, leaves that response or correct pattern out of the LMS record with a console warning. The result is still recorded.
- Without `options`, ids are slugged as written, and strict LMSs reject any id that is not one character from `0`-`9` or `a`-`z`. Tessera logs a console warning when it sends one.

Ids inside a response (list items, matching ids, `performance` step ids, the `likert` value) must be SCORM identifiers. Send short ids (`strongly_agree`), not display text, and show the label in the widget. SCORM keeps ids of ASCII letters, digits and `_` as written; in any other id it drops accents (`café` → `cafe`), records letters of other scripts as code points (`東京` → `u6771u4EAC`) and slugs the rest to `_` (`Step 1` → `Step_1`). cmi5 and xAPI send ids as written. Give ids that differ in more than punctuation or accents: Tessera warns when two ids in one question record as the same id (`a b` and `a-b` both become `a_b`), and when SCORM changes any other `likert` value (`Strongly agree` → `Strongly_agree`), since values from different learners can merge. Choice and matching answers record and grade each item once.

`performance` step values:

- Graded in order: response step N against correct step N, as SCORM 2004 and xAPI read the correct pattern.
- Graded by their text as written, so `3` and `'3'` match.
- Sent as written, except on SCORM 2004, where some LMSs accept only ASCII letters, digits, `_` and `.`, or a negative decimal with 1 to 5 digits before the point and at most 18 after (`-0.5`, not `-.5`): write correct values that way. A decimal written another way records in one of those forms when it fits (`+3` → `3`, `-.5` → `-0.5`, fraction digits past 18 cut), and any other value as an id, by the rule for ids above (`turn left` → `turn_left`). Tessera warns when this changes a correct value, or makes the LMS record and the result disagree on whether a value matches.
- A correct step value written `min[:]max` (either end optional, as in `1[:]5` or `[:]10`) matches any decimal step value inside the range, ends included.
- Write each range end as digits with an optional `-` and fraction (`0.5[:]1`, not `.5[:]1` or `1 [:] 5`). Any other text holding `[:]` matches only that exact text: Tessera warns in dev.
- Put the smaller end first, here and in a `numeric` `correct`. A range with its minimum above its maximum matches no answer: Tessera warns in dev and leaves it out of the LMS record.
- SCORM 1.2 has no range syntax, so it leaves a correct answer holding a range out of the LMS record. The result is still recorded.
- Some SCORM 2004 LMSs reject a correct answer holding a range, though the standard allows it. The response and result still record.

SCORM 2004 records at most 36 list items (250 `performance` steps) and rejects a correct answer that repeats an item or starts or ends in whitespace. Don't start a `fill-in` or `long-fill-in` answer or response, or a `fill-in` `[,]` part, with `{lang=`, `{case_matters=` or `{order_matters=`: SCORM 2004, cmi5 and xAPI can read it as a delimiter or reject it. Tessera leaves out each value the LMS would misread or reject, with a console warning naming the cause. The result is still recorded.

```ts
response: () => ({
  type: 'choice',
  response: selected ? [selected] : [],
  correct: ['speed-limit'],
  options: [
    { id: 'stop', text: 'Stop' },
    { id: 'yield', text: 'Yield' },
    { id: 'speed-limit', text: 'Speed limit' },
    { id: 'merge', text: 'Merge' },
  ],
});
// SCORM 1.2 → "2"   SCORM 2004 → "3.Speed_limit"   cmi5 → "speed-limit"

// sequencing: response/correct are ordered id lists; options carries every id
response: () => ({
  type: 'sequencing',
  response: order, // e.g. ['mercury', 'venus', 'earth']
  correct: ['mercury', 'venus', 'earth'],
  options: ['venus', 'earth', 'mercury'],
});
```

## `useQuestion`

Register a question widget so the runtime can submit, score, persist, and report it. Returns a `Question` plus standalone-only methods.

- **Inside a quiz:** the shell drives submission. The widget calls `setAnswer()` on input, `setRender(snippet)` once at mount, and reads `locked`/`feedbackVisible`/`answer`. The widget never reports; `useQuiz().submit()` reports every question. `submit()`/`retry()` are no-ops here.
- **Standalone:** the widget owns Submit and Try again. [`QuestionReview`](recipes.md#recipe-2b-custom-question-widget-for-a-custom-quiz-shell) renders both: put it and the question's controls inside one wrapper element, because Try again focuses the first control in it. Or write your own: a button calling `q.submit()`, disabled until `q.answerComplete`, and one calling `q.retry()` under `{#if q.canRetry}`. Set `graded: true` to count toward the page score; the page also needs `pageConfig.graded: true` to count toward course success.

```ts
function useQuestion(opts: {
  id: string; // required non-blank string (throws otherwise); unique on the page; LMS interaction id (ASCII letters, digits, underscores)
  text?: string; // the question as the learner reads it; the LMS shows it as the interaction's description (not in SCORM 1.2)
  graded?: boolean; // standalone only
  pool?: string; // the quiz.draw pool this question is drawn from; ignored standalone
  response: () => Interaction | undefined; // current answer, or undefined while unanswered; read at submit, on each commit() and when quiz feedback locks the question, so it must be up to date by then, including `correct`; later changes to a locked answer do not count
  score?: () => number; // standalone-only override (0–100)
  weight?: number; // page-level rollup weight (default 1)
  maxRetries?: number; // standalone retry cap, counted across visits to the page (default Infinity); ignored inside a quiz
  initial?: unknown; // the answer to start with, and go back to on reset() and retry; see "Holding the answer"
  complete?: () => boolean; // is the answer fully specified? default true
  reset?: () => void; // put back state kept outside `q.answer`, such as a shuffled order; runs on q.reset() and retry, after the answer goes back to `initial`
  restore?: (response: Interaction['response']) => unknown; // put a saved answer back, typed as your response()'s `response`; see "Returning to a question"
}): Question & {
  submit(): void; // standalone: own check, no-op until q.answerComplete. quiz: no-op
  reset(): void; // put the answer back to `initial`; after a standalone submit, same as retry(). quiz: no-op while locked
  retry(): void; // standalone: no-op unless canRetry. Always a no-op inside a quiz
  readonly canRetry: boolean; // standalone: true after a submit that scored under 100, until maxRetries is hit
  readonly retryCount: number; // standalone: retries spent, counted across visits to the page
  readonly mode: 'standalone' | 'quiz';
  setRender(render: unknown): void;
};
```

See [Recipe 2b](recipes.md#recipe-2b-custom-question-widget-for-a-custom-quiz-shell) for a full widget and [Recipe 3](recipes.md#recipe-3-graded-standalone-question) for a graded standalone.

### Holding the answer

Keep the answer in `q.answer` only. Show it from there, change it with `q.setAnswer()`, and read it in `response()`. Do not copy it into the widget's own `$state`: the copy can disagree with what the quiz has.

```svelte
<script>
  const q = useQuestion({
    id,
    initial: 5,
    response: () => ({
      type: 'numeric',
      response: q.answer,
      correct: { min: 7 },
    }),
    restore: (saved) => saved,
  });
</script>

<input
  type="range"
  max="10"
  bind:value={() => q.answer, q.setAnswer}
  disabled={q.locked}
/>
```

- **Without `initial`, `q.answer` is `undefined` until the learner answers.** Have `response()` return `undefined` or an empty response then.
- **`null` counts as unanswered too.** `bind:value` on a number input gives `null` when the learner empties it.
- **`q.answer` can be `undefined` even with `initial`**, when a submitted question [comes back without its answer](#returning-to-a-question). Read it with a fallback where the markup needs a value, such as `q.answer ?? []`.
- **An `initial` answer counts as answered**, so the learner can submit it untouched and the LMS records it as their answer. Leave `initial` out when they must choose, as in a survey, or pass `complete` when it is a blank such as `''` or `[]`.
- **Without `initial`, do not use `bind:value` on a `<select>`, range or color input, or `bind:checked` on a checkbox.** Each answers the question on mount with whatever the input shows. Set the value one way instead:
  - Range or color: `value={q.answer}` with `oninput={(e) => q.setAnswer(e.currentTarget.value)}`, or `valueAsNumber` for a range.
  - Select: `value={q.answer ?? ''}` with `onchange={(e) => q.setAnswer(e.currentTarget.value)}`, and a first `<option value="" disabled>` so nothing looks chosen.
  - Checkbox: `checked={q.answer ?? false}` with `onchange={(e) => q.setAnswer(e.currentTarget.checked)}`.
- **Set a starting value with `initial`, not with `q.setAnswer()` on mount.** `setAnswer()` starts a `draw` or `shuffle` quiz's attempt, so a question that mounts later is left out of it. `initial` does not.
- **Do not copy state into the answer with `$effect(() => q.setAnswer(value))`.** Retry clears the answer, and the effect does not rerun if `value` stays the same, so the widget shows a value the quiz does not have.
- **Pass `setAnswer()` a new array, object or `Map`** instead of changing the current one, or the widget does not update.

### Returning to a question

A submitted answer is saved with the page's progress and comes back when the learner returns to the page, in the same session or a later one.

| Mode       | What comes back                                                                                                                                                                                    |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Standalone | The question mounts `submitted` with its score, `correct` and `retryCount`. A score of 100 stays locked (`isLockedCorrect`, no `canRetry`); a lower one offers a retry until `maxRetries` is spent |
| Quiz       | The results, with the best attempt's answers ready to review                                                                                                                                       |

Pass `restore` to show the answer again. Rules:

- It is called once, inside `useQuestion()`, with the `response` value your `response()` returned at submit. Declare any state it writes **above** the `useQuestion()` call. `q` does not exist yet, so do not read it there.
- Return the answer in the form the widget passes to `setAnswer()`; it becomes `q.answer`. With no return value, `q.answer` is the response.
- A retry the learner clicked but did not resubmit is not saved: the question comes back showing the last submitted answer.
- A standalone widget needs a Try again control (see [`useQuestion`](#usequestion)). A wrong answer stays submitted and locked across visits, so without one the learner cannot answer again.

```js
const q = useQuestion({
  id,
  response: () => ({
    type: 'choice',
    response: q.answer != null ? [String(q.answer)] : [],
    correct: [String(correct)],
    options: options.map((text, i) => ({ id: String(i), text })),
  }),
  restore: ([choice]) => Number(choice),
});
```

An answer does not come back when the widget has no `restore`, which also keeps it out of the save and raises a console warning in dev, or when the save had no room for it (see [the suspend data limits](export.md#lms-behaviour)). The score, `correct`, retries and lock still do: a standalone question mounts submitted with no answer shown, and a quiz reports `restored`.

## `useQuiz`

Orchestration hook for any `quiz.svelte` (and the built-in `<Quiz>`). Throws on a page without `pageConfig.quiz`.

- **A custom shell must render `children`**, visibly or hidden. Questions register only when they mount, so a shell that drops `children` has nothing to score.
- **A question stays registered once it mounts.** To show one question at a time, hide the others rather than unmounting them.
- **`questions` lists only the current attempt, in its order.** Under `draw` or `shuffle` it is empty until the quiz draws, once its questions register, whether the page renders them at mount or the shell renders them later. Every per-question rule (`canSubmit`, the score, LMS reporting, the save, review) covers only the attempt. In an inline-layout shell, a custom widget must wrap its markup in `{#if q.inAttempt}`, or a question left out of the attempt still shows and takes answers that never count.
- **Only `submit()` scores the quiz.** It reports every question to the LMS, records the page score and marks the quiz Completed/Passed/Failed.
- **In `immediate` mode, call `quiz.revealFeedback(q)` before `q.commit()`,** as the built-in `<Quiz>` does. Revealing locks the answer, so the one reported is the one scored.
- **`tessera-quiz-complete` is a notification, not the scoring path.** A shell that passes `element` gets it dispatched there after `submit()`, with `detail: { score, scored }` from that attempt. Dispatching it yourself is a build error.
- **Widgets call `setAnswer()` only; the shell decides when an answer is final.** Call `q.commit()` to report one question before the end, and still call `submit()` at the end.

```ts
function useQuiz(opts?: { element?: () => HTMLElement | null }): {
  readonly state: 'answering' | 'submitted' | 'reviewing';
  readonly questions: ReadonlyArray<Question>;
  readonly canSubmit: boolean;
  readonly canRetry: boolean;
  readonly score: number; // 0–100, to 2 decimal places; the attempt just submitted, or the restored result
  readonly bestScore: number; // highest across attempts, a scored one over a placeholder; this is what the LMS gets
  readonly scored: boolean; // false when no question has a `correct`: `score` is a placeholder 100
  readonly passingScore: number; // resolved at runtime (config + LMS mastery override)
  readonly attemptCount: number;
  readonly restored: boolean; // results came from saved progress without their answers
  readonly feedbackMode: 'review' | 'immediate' | 'never'; // pageConfig.quiz value, default 'review'
  readonly maxAttempts: number; // pageConfig.quiz value, default Infinity
  submit(): void;
  retry(): void;
  startReview(): void;
  exitReview(): void;
  revealFeedback(q: Question): void; // immediate-feedback flow; no-op until q.answerComplete
};
```

- **Show `bestScore` whenever `bestScore > score`.** `score` is the latest attempt; the LMS and the navigation gate use `bestScore`.
- **Branch on `restored`.** A result restored from saved progress opens in the `submitted` state with the best score, the attempt count and that attempt's answers, ready to review. `restored` is `true` when the answers did not come back (see [Returning to a question](#returning-to-a-question)), or a question of a drawn attempt did not register: every `q.correct` is `null`, `q.feedbackVisible` is `false`, and `startReview()` is a no-op. Show the score and a Retry button; don't offer Review or a per-question breakdown.
- **Hide the score when `scored` is `false`.** No question has a `correct`, so show only that the answers were submitted, on a restored result too.
- **Read `passingScore` from this hook**, not from `course.config.js`: an LMS mastery score overrides the config at launch.

## `useNavigation`

```ts
function useNavigation(): {
  readonly currentPage: ManifestPage;
  readonly currentPageIndex: number;
  readonly pages: ManifestPage[];
  goTo(slug: string): void;
  goToIndex(index: number): void; // no-op for a locked page or an index that is not a whole number in range
  next(): void;
  prev(): void;
  readonly canGoNext: boolean; // false when the next page is locked
  readonly canGoPrev: boolean; // false when the previous page is locked
  canAccess(slug: string): boolean; // first page with that slug; slugs repeat across lessons
  canAccessIndex(index: number): boolean; // use this when iterating pages or sections
  readonly sections: ManifestSection[]; // course tree: { title, slug, lessons: [{ title, slug, pages }] }
  prefetch(index: number): void; // start loading a page's module, e.g. on hover; no-op for locked pages
};
```

Each `ManifestPage` exposes `slug`, `title`, and `index`.

## `useProgress`

```ts
function useProgress(): {
  readonly visitedPages: Set<number>;
  readonly completedPages: number; // visited pages, minus unsubmitted quiz pages and graded pages still awaiting a score
  quizScore(pageIndex: number): number | undefined; // 0–100, to 2 decimal places; undefined until the quiz is submitted
  quizUnscored(pageIndex: number): boolean; // true once a quiz with no `correct` on any question is submitted: its quizScore is a placeholder 100, so show no score
  pageScore(pageIndex?: number): number | undefined; // 0–100, to 2 decimal places; graded quiz score, else the page's graded standalone mean; undefined until answered. Defaults to the page on screen
  pageUnscored(pageIndex?: number): boolean; // true when that pageScore is a placeholder 100: a submitted quiz with no `correct`, or graded standalone answers that all have no `correct` and no `score()`, so show no score. Defaults to the page on screen
  readonly gradedScore: { average: number; attempted: boolean }; // course-wide, to 2 decimal places; what successStatus is judged on
  readonly passingScore: number; // 0–100; reflects an LMS masteryScore override when one is supplied
  readonly chunkProgress: Map<number, number>; // pageIndex → highest revealed chunk index
  readonly completionStatus: 'incomplete' | 'complete'; // live, so it can drop after the LMS is told complete; the LMS stays complete
  readonly successStatus: 'unknown' | 'passed' | 'failed'; // passed only once the course completes, then held
  markVisited(pageIndex: number): void; // no-op for an index that is not a page in the course
  markChunk(pageIndex: number, chunkIndex: number): void; // same, and for a chunkIndex that is not a whole number
};
```

`pageScore`: a standalone-question page renders no score on its own, so read it and print it as is.

- **Only the questions answered so far count**, so a three-question page reads 100% after one correct answer. Print it once the page is done, or label it.
- **Only graded work counts.** Practice answers and an ungraded practice quiz read `undefined`.
- **Show no score while `pageUnscored()` is `true`:** the 100 is a placeholder. A page that mixes such questions with scored ones reads `true` until a scored one is answered.

`gradedScore`: the course average that `successStatus` is judged on. Use it for a course or module summary page; averaging `quizScore` by hand omits standalone questions and drifts from the LMS. `attempted` is `false` until at least one graded page is answered.

- **Unanswered required graded pages count as 0**, so a learner who has aced two of four equally weighted required quizzes reads 50%. Show it after the graded pages, or label it ("course score so far").
- **Print it as is.** Rounding it further can print "70%" beside `failed` when the average is 69.67.
- **Don't derive pass/fail from it.** Read `successStatus`. `passingScore` is 0 under manual mode with no quiz verdict, so guard any pass mark you display.

```svelte
<script>
  import { useProgress } from 'tessera-learn';
  const progress = useProgress();
  const { average, attempted } = $derived(progress.gradedScore);
</script>

{#if attempted}
  <p>Course score so far: {average}%</p>
  {#if progress.passingScore > 0}
    <p>Pass mark: {progress.passingScore}% &middot; {progress.successStatus}</p>
  {/if}
{/if}
```

## `useCompletion`

Active under `completion.mode: "manual"` only. See [Manual completion](scoring.md#manual-completion).

```ts
function useCompletion(): {
  markComplete(): void; // idempotent: only the first call per session has an effect
  readonly completionStatus: 'incomplete' | 'complete'; // live, same as useProgress().completionStatus
};
```

## `usePersistence<T>(key)`

Per-widget persistent state, JSON-serializable only: a value that isn't (a `BigInt`, a cycle) lasts the session but is left out of the save, with a console warning. Survives reload on every adapter (`localStorage` / SCORM `cmi.suspend_data` / xAPI State API). Reads sync; writes batched. Keys are namespaced per course. Keep values small: see the cap under [LMS behaviour](export.md#lms-behaviour).

```ts
function usePersistence<T>(key: string): {
  get(): T | null;
  set(value: T): void;
};
```

```js
const store = usePersistence('notes:v1');
let notes = $state(store.get() ?? '');
$effect(() => store.set(notes));
```

Not for a question's answer: `useQuestion({ restore })` brings a submitted answer back.

## `useCourse`

Course identity from `course.config.js`, for layouts and headers, and the session's exit. Use it instead of importing the config file.

```ts
function useCourse(): {
  readonly title: string;
  readonly logo: string | undefined; // branding.logo with $assets/ resolved, ready for <img src>; undefined when unset or empty
  readonly canExit: boolean; // true under an LMS once the launch finishes, until the session ends; false on the web
  exit(): Promise<void>;
};
```

`exit()`:

- Saves progress and ends the LMS session. Does nothing while `canExit` is false.
- Sends the learner to the cmi5 `returnURL` when there is one; otherwise shows a "Session ended" screen.
- Does not confirm, and the session cannot resume. The default layout's **Exit course** button confirms first; a custom layout must confirm in a `<dialog>`, never `window.confirm()` (sandboxed LMS iframes make it return false without asking).

```svelte
<script>
  import { useCourse } from 'tessera-learn';
  const course = useCourse();
  let confirmExit = $state();
</script>

{#if course.canExit}
  <button type="button" onclick={() => confirmExit.showModal()}>
    Exit course
  </button>
  <dialog bind:this={confirmExit} aria-label="Exit the course?">
    <p>Exit the course? Your progress will be saved.</p>
    <button
      type="button"
      class="tessera-btn-secondary"
      onclick={() => confirmExit.close()}
    >
      Cancel
    </button>
    <button
      type="button"
      class="tessera-btn-primary"
      onclick={() => course.exit()}
    >
      Exit course
    </button>
  </dialog>
{/if}
```

## `isCorrect(interaction)`

Pure helper. Returns `true`, `false`, or `null` (when the interaction has no `correct`).

```ts
function isCorrect(i: Interaction): boolean | null;
```
