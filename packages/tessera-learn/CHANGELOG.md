# tessera-learn

## 0.17.1

### Fixes

- 2fad638: The page loading bar starts over from empty on every page load, including one that starts while another page is still loading or has just finished. "Still loading…" now goes away as soon as the page loads, and screen readers announce it more reliably.

## 0.17.0

### Breaking changes

- 7858cc0: Some custom question widgets need a change. To upgrade:
  
  - Pass `q.setAnswer()` a new array or object. Changing `q.answer` in place no longer updates a standalone widget.
  - Replace `$effect(() => q.setAnswer(value))` with `initial`, and read `q.answer`. In a `draw` or `shuffle` quiz, a retry can now leave that widget unanswered.
  - Record the answer with `q.setAnswer()` or `initial` in a standalone widget with its own Submit button. Without it, `q.submit()` and `q.commit()` now do nothing.
- 5d62630: `version` in `course.config.js` must be a string that starts with a digit and has only ASCII letters, digits, `.`, `-`, `+` and `_`, for every export standard. Any other fails validation. To upgrade, change it to fit, such as `v2` to `2.0.0` or `12/25/2026` to `2026-12-25`. The zip name uses at most its first 100 characters.

### Behavior changes

- b2c5091: `tessera export` writes the SCORM, cmi5 or xAPI zip to an `exports/` folder in the course instead of the course folder itself. The zip is named `<title>-<version>-<standard>-<timestamp>.zip`, such as `my-course-1.0.0-scorm12-20261227T153012Z.zip`, and an export no longer deletes earlier zips. `tessera duplicate` leaves out `exports/` and copies your own zips. A web export still writes to `dist/`.
  
  In an existing workspace:
  
  - Add `/courses/*/exports` to `.gitignore`, in place of `/courses/*/*.zip` if it is there.
  - Update any script that picks up the zip: match the standard, such as `exports/*-scorm12-*.zip`, and take the newest, because each export has a new name.
  - Move or delete old exported zips in the course folders.
  - If a course already has an `exports/` folder of your own, rename it: Git ignores it and `tessera duplicate` leaves it out.
  - Change `build.outDir` if a `tessera.config.js` sets it to `exports`.
- cca5a9c: With `feedbackMode: 'immediate'`, a custom widget's `response()`, including `correct`, must be up to date when feedback shows. A `correct` filled in later is ignored, and the question is left out of the score.
- 7858cc0: A standalone `q.submit()` and every `q.commit()` do nothing until the answer is complete, so a blank or half-built answer is no longer scored or reported to the LMS. To accept partial answers, leave out `complete` or have it return `true` for them. `null`, which an emptied number input gives, now always counts as unanswered; before, it could reach the LMS as the text `null`, marked correct.

### New and improved

- 7858cc0: `useQuestion()` takes an `initial` answer, for a widget that starts with a value, such as a slider. Reset and retry go back to it. In a quiz, `q.reset()` now clears the answer too, and `q.setAnswer()` does nothing while the question is locked.

### Fixes

- 6c19bd6: Buttons in the built-in components, the course template and the authoring guide examples no longer submit a `<form>` placed around them.
- cca5a9c: A question's score and reported answer stay as they were once it is locked, even if a custom widget changes its own value afterwards.
- 6a4658e: Fix `Matching` keeping a matched item highlighted and announced as `aria-pressed="true"` after the question is submitted.
  
  Thanks @zjwnb1997-commits for their first contribution!
- 0882d2f: Console warnings and errors that started with `Tessera:`, `Tessera cmi5:`, `Tessera xAPI:` or `Tessera (dev):`, and several with no prefix, now start with `[tessera]`, `[tessera cmi5]` or `[tessera xapi]`. Searching the console for `[tessera` finds them all. If you filter logs on the old text, update the filter.
- 7858cc0: A quiz's `submit()` that is refused inside an `$effect`, such as when a timer runs out, no longer submits the quiz later when the learner answers the last question. In the same way, `revealFeedback()` no longer locks a question again after a retry, and `q.commit()` no longer reports each later answer.
- cca5a9c: Custom widgets that call `q.setAnswer()` on mount no longer log that the learner answered, or that a `draw` quiz has too few questions while the rest are still registering.
- 3e429da: A `Sorting` target only accepts its own question's card. Dropping selected text, a file or another question's card on it no longer places the current card.
- 3f38fbd: A few console and error messages change punctuation or say "course root" instead of "project root".
- 817303d: The authoring guide's update steps find breaking changes, behavior changes and saved progress resets by their changelog heading as well as by label.
- 217dec3: When `sendStatement` is refused because the queue is full or the session has ended, the destination's `error.name` is now `XAPISendError` instead of `XAPIConfigError`. The send that gets a second 401 in a row now reports `XAPIConfigError`, like the sends after it. When an `auth` or `actor` resolver throws, the original error is kept as `error.cause`.

### Dependencies

- b698328: `svelte-check` 4.8.1 → 4.8.2
- b698328: `svelte` 5.61.1 → 5.63.0
- 022eb0d: `vite` 8.4.4 → 8.4.6
- 3e8a737: `@sveltejs/vite-plugin-svelte` 7.3.3 → 7.4.0

### Internal

- 5c22fd6: The quiz and saved progress now share one rule for picking the best attempt.
- 4645cf4: Helpers used by the components, runtime and plugin now live in one shared folder.
- 8074c79: The built-in components no longer use Svelte syntax that is deprecated as of Svelte 5.62, and the question and quiz markup is simpler.

## 0.16.1

### Patch Changes

- 2c82720: Fix `tessera export` writing no LMS package when the `TESSERA_A11Y_AUDIT` environment variable was set.
- 72f4b33: A course now runs and builds when its path, or the name of a file in `styles/`, contains an apostrophe.
- 783a78a: A page saved as UTF-8 with a byte order mark no longer fails validation with a `pageConfig` error.
- 4b9e63b: Commands without a course name also work from a folder inside a course, such as `courses/my-course/pages`. The workspace root and `courses/` still ask for a name.
  
  Thanks @karabarez!
- 8b2c96d: - `playwright` 1.66.0 → 1.66.1
  - `svelte-check` 4.8.0 → 4.8.1
  - `svelte` 5.60.2 → 5.61.1
- aaaf7df: - `vite` 8.4.2 → 8.4.4
- 726eb3d: Internal: a dev server test no longer fails at random. No change for course authors.
- 907b633: Internal documentation updates. No change for course authors.
- f135642: - `tessera duplicate` now gives the copy its own `id` wherever the `id` sits in the object `course.config.js` exports, including in a one-line config or under a double-quoted key. Before, the copy could keep the source course's `id` and share its saved progress. If the config exports a variable or a function call, the `id` is left alone and the command warns you to set it.
  - `tessera duplicate` no longer changes the source course through a symlink. Symlinks are copied as they are, so links to `shared/` still work. A symlink that would break in the copy, or lead to the wrong file or the source course, stops the command with an error.
  - `tessera duplicate` reminds you to change any `xapi` `activityId` in the copy.
  - If `tessera new` or `tessera duplicate` fails part way, it prints a short error and removes the new folder, or names the folder if it can't be removed.
  - The "Available courses" list includes courses whose folder is a symlink.
- 64c580a: `tessera duplicate` now copies files and folders named `dist`, `.vite`, `a11y-report.json` or `.tessera*` when they are inside a subfolder of the course, such as a prebuilt widget in `assets/widget/dist/`. Only the build output directly in the course folder is left out.
  
  Thanks @karabarez for their first contribution!
- b0760d3: Importing `tessera-learn` in a TypeScript project that doesn't load `vite/client` no longer reports `Property 'env' does not exist on type 'ImportMeta'`.
  
  The main entry now loads `vite/client`. If your project has its own declarations for `import.meta.env` or for asset imports such as `*.svg`, remove any that conflict. If it also loads `vite/client` with `skipLibCheck` off, use the same Vite version as `tessera-learn`.
- a491474: The error shown when an LMS export is opened outside an LMS, and the hints the `tessera` CLI prints, suggest commands that work from the workspace root.
- fe15141: A custom quiz question that clears its answer with `setAnswer(undefined)` now counts as unanswered, and clearing a locked question does nothing. `revealFeedback()` does nothing until the question's answer is complete.
- bc999d7: `useQuiz()` methods can now be destructured or passed as callbacks.
- 2f22bd4: Internal cleanup. `tessera-learn/plugin` no longer exports the unused types `AuditOptions` and `ImpactLevel`.
- 67bfa91: `tessera dev` finds the third-party packages a course uses when it starts, so the page no longer reloads by itself when one first loads. Each course keeps its own Vite cache in its `node_modules/.vite`, so starting one course's dev server can't remove the packages another is using.
- 9d6689b: A SCORM course shows the "This course couldn't start" screen when the LMS refuses `Initialize`, instead of running without recording anything. If the session is already open, the course starts and loads its saved state.
- 32b23f6: Internal cleanup of the SCORM adapters. No change to what they send to the LMS.
- 4432596: A syntax error in `course.config.js`, `_meta.js`, `course.runtime.js` or a page now reports what is wrong with its line and column, such as `could not parse, Unexpected token (3:2)`.
- ea4a31f: Internal test cleanup.
- 594a522: The "Available courses" list only shows names the commands accept. A course folder with a name they reject, such as `courses/Intro`, is listed separately with the reason.
  
  Thanks @karabarez!
- c785947: On Windows, relative paths in Tessera's messages now use `/`, as on macOS and Linux.

## 0.16.0

### Minor Changes

- a058e40: The built-in icons share one outlined style and follow the theme colors, replacing emoji and text symbols. The default `--tessera-warning` is darker (`#b45309`) so the warning icon stands out on light themes; set a lighter one on dark themes. The info callout uses `--tessera-primary-on-bg` when it's set.
- 31199eb: In an immediate-feedback `Quiz`, keyboard focus stays on the Submit button after the last question, unless the question's feedback takes it.
  
  On phones, quiz progress reads "Question 2 of 3" instead of "2/3".
  
  **Breaking:** these quiz classes are gone. Style the replacement instead:
  
  - `.tessera-quiz-progress-desktop`, `.tessera-quiz-progress-mobile` → `.tessera-quiz-progress-text`
  - `.tessera-quiz-btn-submit` → `.tessera-quiz-nav .tessera-btn-primary`

### Patch Changes

- 1708147: - `acorn` 8.19.0 → 8.19.2
- 72e84ed: - `vite` 8.4.1 → 8.4.2
- e4ef9f5: - `playwright` 1.65.2 → 1.66.0
  - `svelte-check` 4.7.9 → 4.8.0
  - `tsdown` 0.23.8 → 0.23.10
- f981a12: An LMS package opened where no LMS is found shows the "This course couldn't start" screen instead of a blank page.
- 10e3fcd: Internal: a question that unmounts right after Submit or Try again no longer runs its pending focus move. No change for learners or authors.
- ffef7c7: Internal: shared development and build tools are declared once for the whole repo. No change for course authors.

## 0.15.0

### Minor Changes

- e657a96: **Breaking:** the `ctx.manifest` a custom `canAccess` receives no longer has `totalPages`. To upgrade, use `ctx.manifest.pages.length`.
- bdc7510: `MultipleChoice` marks correct and incorrect options with a check and a cross, and shows the selected option in Windows High Contrast mode. The result line below each question is now text only.
  
  **Breaking:** `input` rules in course CSS now restyle `MultipleChoice` radios. Rename `.tessera-mc-radio-custom` → `.tessera-mc-option input`.
- 21f2a64: A quiz can draw its questions from a bank: `quiz.draw` sets how many each attempt asks, from every question or per named `pool`, and `quiz.shuffle` randomizes their order. A full retry draws again. Leaving or reloading before Submit asks the same questions, and a return visit after it gets them back for review.
- 66234e3: `RevealModal` renders its trigger as a button, so it opens from the keyboard. **Breaking:** the `trigger` snippet is now the button's content: keep only its text or image, with no `<button>` inside. Screen reader fixes for `Image`, `AccordionItem` and `Sorting`.
- 6f4c044: Matched pairs in `Matching` stay in line across the two columns. In `Sorting`, the remove button is larger, the "Correct arrangement:" title is a lighter color, and results show the same icons as `MultipleChoice`. Adds the `--tessera-spacing-xs` token (`0.25rem`).
  
  **Breaking:** the built-in questions now share some class names, so custom CSS aimed at the old ones stops applying. To upgrade, rename them:
  
  - `.tessera-mc-question`, `.tessera-fitb-question`, `.tessera-matching-question`, `.tessera-sorting-question` → `.tessera-question-text`
  - `.tessera-fitb-correct-answer`, `.tessera-matching-correct-pairs`, `.tessera-sorting-correct-list` → `.tessera-question-answers`
  - `.tessera-matching-correct-pairs-title`, `.tessera-sorting-correct-title` → `.tessera-question-answers-title`
  - `.tessera-matching-correct-pair`, `.tessera-sorting-correct-item` → `.tessera-question-answers p:not(.tessera-question-answers-title)`
  - `.tessera-matching-unmatch`, `.tessera-sorting-remove` → `.tessera-question-remove`
  
  To style one question type, put its class first: `.tessera-mc`, `.tessera-fitb`, `.tessera-matching` or `.tessera-sorting`.
- 0783723: `RevealModal` text is readable on a dark theme. A `<dialog>` in a custom layout is centered, follows the theme and locks page scroll while open as a modal. Previous and Next in the default layout sit at either side of the content. Button sizes and colors are more consistent.
  
  **Breaking:** some built-in class names changed, so custom CSS aimed at the old ones stops applying. To upgrade, rename them:
  
  - `.tessera-quiz-btn-secondary` → `.tessera-btn-secondary`
  - `.tessera-error-retry` → `.tessera-error button`
  - `.tessera-page-nav-btn`, for the exit dialog's buttons → `.tessera-exit-dialog button`
  - `.tessera-modal-content`, for the modal's corners, shadow or height limit → `.tessera-modal`
  - `.tessera-sidebar-overlay.visible` → `.tessera-sidebar-overlay`
- 0de2d35: `tessera export` builds its zip with fflate instead of archiver, so a project installs fewer packages. A failed export keeps the previous zip. A broken symlink in the course's files is left out of the export instead of failing it.

### Patch Changes

- ba57e72: `Carousel` numbers its slides by position and keeps the selected slide when a `CarouselSlide` inside `{#if}` or `{#each}` hides, shows or moves. When the selected slide hides while it has focus, focus moves to the dot of the slide that replaces it.
- 3979787: - `@sveltejs/vite-plugin-svelte` 7.3.2 → 7.3.3
- dc4f5d2: - `vite` 8.4.0 → 8.4.1
- 5e01730: - `playwright` 1.65.1 → 1.65.2
  - `svelte-check` 4.7.8 → 4.7.9
  - `svelte` 5.59.2 → 5.60.2
  - `tsdown` 0.23.7 → 0.23.8
- 2a75808: Both packages require Node.js 24.2 or later. The `tessera` and `create-tessera` CLIs did nothing on Node 24.0 and 24.1.
- 10d21f4: In a standalone `FillInTheBlank`, the Enter that confirms input method text (Japanese, Chinese, Korean) no longer submits the question. The next Enter submits.
- 1add884: A failed launch shows its own screen, which tells the learner to open the course again from where they launched it. The technical message moves into a collapsed "Technical details" section.
- c76b067: The dev server falls back to `localStorage` when no LMS is found, even when `NODE_ENV` is `production`. Its warning now says what is missing, such as which launch parameters a cmi5 or xAPI course needs. A cmi5 launch now fails with a clear error when the fetch URL returns an empty token or malformed JSON, instead of sending the response text as the credential.
- 7e2ce8b: Ship the course manifest as plain JSON instead of a base64 string. A page with `weight: Infinity` now counts as weight 1, as its build warning says.
- a472419: `structuredClone` of `ctx.page`, `ctx.manifest` or `ctx.config` in a `course.runtime.js` `canAccess` no longer throws `DataCloneError`.
- 5dfadbc: Make `QuizEngine`'s index-based methods private. Widgets and quiz shells use the question handles.
- 884a6d6: Store validation diagnostics as structured records. The printed output is unchanged.
- f3249d6: Tidy the built-in component scripts. A long section title in the sidebar no longer squashes its arrow, and its lines align left. Long accordion and section titles keep a gap before the arrow. A long result label no longer squashes its icon.
- d3c277c: Tidy internal code in the Vite plugin and the two CLIs. No change for course authors.
- 018712f: Tidy the internal xAPI agent, credential and statement checks. A few of their error messages are worded differently.
- 0a2d580: The authoring guide notes that `@playwright/test` satisfies the `tessera a11y` audit's `playwright` requirement.
  
  The `tessera-learn/plugin` type declarations no longer import the optional `playwright` and `@axe-core/playwright` peers.
- c0ebd6a: Remove an unused retry-count parameter from the SCORM adapters' internal retry helper.

## 0.14.1

### Patch Changes

- d2044e2: `tessera a11y` needs `@axe-core/playwright` 4.14.1 or later; older versions hang on a page with a same-origin iframe sandboxed without `allow-scripts`. New projects start on 4.14.1.
- 9d02a87: - `@axe-core/playwright` 4.14.0 → 4.14.1
  - `@sveltejs/vite-plugin-svelte` 7.3.1 → 7.3.2
  - `@types/node` 26.6.6 → 26.6.11
  - `@vitest/coverage-v8` 5.1.0 → 5.1.2
  - `jsdom` 30.1.3 → 31.0.1
  - `playwright` 1.65.0 → 1.65.1
  - `svelte` 5.57.3 → 5.59.2
  - `vite` 8.3.6 → 8.4.0
  - `vitest` 5.1.0 → 5.1.2

## 0.14.0

### Minor Changes

- 807140f: Add `--tessera-on-primary` and `--tessera-primary-on-bg` so a light primary color can theme buttons, links and selection indicators with enough contrast. The quiz score label uses the success and error colors, so it follows a dark theme. The authoring guide covers light primaries and dark themes.
  
  **Breaking:** `--tessera-primary-light` and `--tessera-primary-dark` are gone. To upgrade, wherever you set or read them, use `--tessera-primary-bg` (now a translucent tint, so the surface behind it shows through) and `--tessera-primary-hover`.
- c2c1e2a: Course text sent to the LMS or LRS (the cmi5.xml and tincan.xml course name and description, question and option text, and the SCORM 2004 interaction description) is tagged with the course `language` in canonical form (`EN-gb` becomes `en-GB`) instead of `en-US`. SCORM 2004 shortens the tag to a form Moodle accepts, such as `ca-ES` for `ca-ES-valencia`.
  
  **Breaking:** `language` is required. A missing or malformed tag (such as `en-x` or `en_US`), or one that names no language (`und`, `mul`, `zxx`), fails the build, and `a11y.ignore` no longer covers it. To upgrade, set `language` to the course's tag, such as `en` or `fr-CA`.
  
  **Behavior change:** a course with `language: 'en'` now reports these texts under `en` rather than `en-US`. Set `language: 'en-US'` to keep `en-US`. Verb names stay `en-US`.
- b8e1690: **Breaking:** Theme colors and fonts now live in one place, your course CSS. Set `--tessera-primary` and `--tessera-font-family` on `:root` in `styles/` in place of `branding.primaryColor` and `branding.fontFamily`, which are removed. `tessera a11y` checks contrast as rendered, replacing the `tessera/primary-contrast` rule.
- a4f35f5: **Breaking:** the course, every section and lesson `_meta.js`, and every page `pageConfig` need a non-empty `title`, and the build fails without one. Titles are no longer made from file and folder names. A section or lesson folder with no pages is left out of the course with a warning and needs no `_meta.js`.
- df334af: `Video` takes an optional `poster` image for native videos, shown in place of the empty box before play.

### Patch Changes

- 1ec9625: `tessera a11y` no longer times out on a page that adds a frame, and waits for frames and fetched content to load before scanning.
- fadaf0d: `tessera a11y` no longer reports findings inside cross-origin frames, such as a YouTube or Vimeo `Video`.
- bc9b048: The `--tessera-primary-bg` and `--tessera-primary-hover` shades and the `Callout` backgrounds now derive from the theme colors in CSS, so they follow a `--tessera-primary` set on `:root` in a course stylesheet. A base theme color in a course stylesheet that isn't a color, such as a gradient on `--tessera-bg`, falls back to its default.
- 3251cbe: Internal quiz cleanup; courses behave the same.
- 190433c: - `@vitest/coverage-v8` 5.0.5 → 5.1.0
  - `playwright` 1.64.1 → 1.65.0
  - `svelte-check` 4.7.7 → 4.7.8
  - `tsdown` 0.23.4 → 0.23.7
  - `vitest` 5.0.5 → 5.1.0
- 1319b3a: - `vite` 8.3.5 → 8.3.6
- 20e3db1: Under cmi5 and xAPI, closing the window sends Terminated and any queued statements even when the saved progress is large. Progress too large to send while the page closes still goes first, but can be lost if the window closes before it arrives. When the last save failed, the Exit button resends the progress and waits for it before sending Terminated.
- 831bd4d: `Video` uses the browser's native lazy loading and no longer shows a placeholder; a native video holds a 16:9 box with no preview frame until played. The `Sorting` card is a native `<button>`. An `AccordionItem` trigger no longer submits a surrounding form.
- cdf8d49: CLI output skips color codes when it isn't going to a terminal or `NO_COLOR` is set. `tessera` shows help for `--help` even after an unknown option.
- 82bbf9d: Screen readers announce `Sorting` and `Matching` as a group named by the question text.
  
  `tessera a11y` now also fails on an `aria-label` on an element with no role, such as a plain `<div>`, when the element has text. Screen readers ignore the label.
- 20ebaf5: Internal cleanup; courses behave the same.
- d3721d8: When an LRS rejects a statement on the retry after a 401, the error now includes the LRS response, as it does on the first attempt. A network error on that retry is now retried with backoff instead of dropping the statement.
- 48c8c13: The build's skipped-heading-level warning (such as `<h2>` followed by `<h4>`) now looks only at real heading elements on the page. Text that merely looks like a heading tag, such as the string in `{'<h4>'}`, no longer triggers it.
  
  The warning for a page missing from a lesson's `pages` array now names the lesson's `_meta.js` file, where the fix goes.
- 95795af: Internal cleanup; courses behave the same.
- 557a712: Internal cleanup; courses behave the same.

## 0.13.0

### Minor Changes

- b3cfa17: Questions report their option text to the LRS: an `Interaction` option can be `{ id, text }`, which built-in questions fill in. xAPI and cmi5 send it as the Answered statement's interaction components (`choices`, `scale`, `source`/`target`, `steps`); responses keep the ids.
- c794319: Questions report their text to the LMS: `useQuestion` takes an optional `text`, which built-in questions fill from `question`. It goes out as the Answered statement's `definition.description` in xAPI and cmi5, and as `cmi.interactions.n.description` in SCORM 2004. Plain xAPI also sends the course title and description on the course activity.
  
  **Behavior change:** Answered statements in xAPI and cmi5 name the launch activity as `parent` instead of `grouping`, so an LRS query that finds them by the course in `grouping` needs to look in `parent`. A `useXAPI()` statement that names the activity as `parent` gets no default `grouping`.
- 5519830: **Behavior change:** a quiz question with no `correct` answer no longer counts as wrong: it is left out of the quiz score and reported to the LMS with no result. A quiz holding one scores higher than before for the same answers, so a learner can pass where they failed. Check the pass mark of any quiz with a survey or reflection question.
  
  A quiz with nothing to score shows no score in the built-in `<Quiz>` and reports `scored: false` on `useQuiz()`, in the `tessera-quiz-complete` detail and through `useProgress().quizUnscored()`.
- ae28d5a: **Breaking:** `MultipleChoice`, `FillInTheBlank`, `Matching` and `Sorting` require a string `id`; it is no longer derived from the prompt. A missing id, or a literal one that is blank or not a string, fails the build, and `useQuestion()` throws on one set at runtime, which shows the error page. To upgrade, give each question a unique `id`.
  
  **Saved progress reset:** a question's id keys its saved answer and its LMS record. A question without an id used `mc-`, `fitb-`, `matching-` or `sorting-` plus its prompt, lowercased, with each run of characters other than `a-z` and `0-9` turned into `-`, trimmed and cut to 40 characters (`What is 2 + 2?` → `mc-what-is-2-2`). Set that id to keep learners' saved answers and the question's LMS history. Any other id loses them for a course already in use.
  
  A page that throws while rendering shows the error page instead of breaking the course.
  
  A graded question with a spread before `graded` and `id` (`<MultipleChoice {...q} id="q1" graded />`) counts toward its page score before it renders, like other graded questions.
- 70fecc0: **Behavior change:** SCORM ids and step answers record in a form every LMS accepts, Moodle included, so an LMS report that spans the upgrade can show one question or answer under two values. Nothing in the course needs to change.
  
  - Response ids (options without text, likert values, performance step names) record as letters, digits and `_`, where SCORM 2004 percent-encoded them (`Strongly agree` → `Strongly_agree`, `speed-limit` → `speed_limit`). On SCORM 1.2 and 2004 they drop accents (`café` → `cafe`) and record letters of other scripts as code points (`東京` → `u6771u4EAC`), so they stay distinct.
  - SCORM 1.2 interaction ids follow the same rule and keep underscores as written (`_q1` stays `_q1`, was `q1`).
  - SCORM 2004 interaction ids replace whitespace and emoji with `_` (`my question` → `my_question`) and a malformed `urn:` prefix with `urn_`, and keep everything else. `tessera validate` warns when a 2004 id will be rewritten, and SCORM courses warn in the console when two question ids record as the same id.
  - SCORM 2004 performance step answers record in a form the LMS accepts (`-.5` → `-0.5`, `turn left` → `turn_left`). Grading still reads them as written. Tessera warns when this changes a correct answer, or makes the LMS record and the result disagree on whether an answer matches.
- b000697: **Behavior change:** SCORM 2004 reports show answer text: a choice, sequencing or matching option with text records as its position and text (`3.Paris_France`) in `learner_response` and `correct_responses`, in place of its id. Built-in questions always pass option text, so an LMS report that spans the upgrade shows the same answer under two values. Rewording an option also changes its recorded value.
- 61fa5ad: **Behavior change:** a standalone question with no `correct` answer and no `score()` is left out of the page score, as in a quiz, and no longer offers Try again. It used to score 0, so a graded page holding one scores higher than before (a right answer beside a survey question: 50 → 100). A graded page of only such questions scores 100 and logs a dev warning, as a graded quiz does. To keep a question in the score, give it a `correct` or a `score()`.
  
  The new `useProgress().pageUnscored()` is `true` for such a page, so a course can show no score.

### Patch Changes

- 3ef7dd7: cmi5 Answered statements and `useXAPI()` statements to `endpoint: 'lms'` start from the LMS's context template, so they keep its publisher grouping and extensions. Other cmi5 statements also keep the launch activity in their grouping, unless the author sets a grouping or names the activity as `parent`.
- 9e36dc3: - `@types/node` 26.6.5 → 26.6.6
  - `scorm-again` 3.4.7 → 3.5.0
  - `svelte` 5.57.2 → 5.57.3
  - `tsdown` 0.23.2 → 0.23.4
- 226a6ac: SCORM 2004, cmi5 and xAPI leave out, with a warning, a fill-in or long-fill-in answer or response the LMS would read as a delimiter or reject: one starting with `{lang=`, `{case_matters=` or `{order_matters=`, or with a `[,]` part that does. Grading still uses it.
  
  cmi5 and xAPI leave out a reversed correct range, with a warning, as SCORM 2004 does.
- 7352a27: SCORM 2004 caps each `[,]`-separated part of a fill-in answer or response at 250 characters, not the whole value, so a multi-part answer within the cap is no longer left out of the LMS record or cut.
- 982d4f0: NVDA in Firefox reliably reads a question's result after Submit, and the first control after Try again: focus now moves once the browser has updated what it tells the screen reader.
- 42e4f1a: cmi5 and xAPI Answered statements percent-encode the question id in the activity id, so an id with a space or `#` still sends a valid IRI. An id with accents or other non-ASCII letters gets a new activity id (`é` → `%C3%A9`).
- b95ceae: SCORM 2004 packages declare that the course sets its own completion and success, so an LMS cannot mark an attempt completed or passed that the course left unreported.
- fa79cd3: The export zip name keeps accented Latin letters of the course title without their accents (`Café` → `cafe-1.0.0.zip`, was `caf-1.0.0.zip`).

## 0.12.1

### Patch Changes

- be00f77: Under SCORM 2004, a case-sensitive fill-in answer can use the full 250 characters: the `{case_matters=true}` prefix no longer counts toward the cap. The prefix also no longer hides leading or trailing whitespace or a repeated `[,]`-separated part, so such an answer is left out of the LMS record with a warning, as it is without `caseSensitive`.
- b709fc0: - `scorm-again` 3.4.6 → 3.4.7
  - `tsdown` 0.23.1 → 0.23.2
- b68feb4: - `vite` 8.3.4 → 8.3.5
- 1edcb41: Course builds now target Chrome/Edge 111, Firefox 133 and Safari 16.4, pinned so a Vite update can't change the supported browsers. The export guide lists them.
- ec7d403: Internal dependency change only; no user-facing change.
- be4a88f: Type-check tests against one shared ES2024 config. No user-facing change.
- dd4a70d: Internal test fix; no user-facing change.

## 0.12.0

### Minor Changes

- c83cf81: **Breaking:** the `.tessera-carousel-controls` wrapper is gone. Previous and Next sit either side of the slide, with the dots below. To upgrade, move custom CSS for the wrapper to `.tessera-carousel-arrow` and `.tessera-carousel-dots`.
  
  Carousel works with a keyboard and a screen reader. Hidden slides can't take focus, and the dots are one Tab stop with arrow keys moving between them. Previous, Next and swipe announce the new slide. Arrow keys change slides only from the dots.
- 93fe03f: `QuestionReview` is exported, so a custom `useQuestion` widget gets the built-in Submit button, result, and Try again, with focus moving to the result and back to the first control. A standalone question with no correct answer shows a neutral Submitted result.
- 7c74aa9: **Breaking:** `--tessera-focus-ring` is gone. To upgrade, wherever you set or read it, use `--tessera-focus-outline` as an `outline` (default `2px solid var(--tessera-text)`) and `--tessera-focus-halo` as a `box-shadow` (default `0 0 0 4px var(--tessera-bg)`).
  
  The focus ring meets 3:1 contrast on any background and shows in forced-colors mode, and it no longer takes `branding.primaryColor`. It is no longer clipped in the sidebar or the accordion, and headings focused only for screen readers (`tabindex="-1"`) show no ring. New `--tessera-shadow-sm` and `--tessera-shadow-lg` tokens set the shadows on the mobile menu button and Sorting cards, and on the exit dialog and RevealModal.
- 1d7e19c: **Breaking:** element selectors and layered CSS in `styles/` now reach built-in components, so a reset such as Tailwind's preflight strips their styling. To upgrade, leave preflight out and scope element rules such as `button { … }` to your own classes.
  
  Framework CSS sits in the `tessera` cascade layer, so a plain rule in `styles/` overrides any built-in component style without matching its specificity.
- 4f1d202: **Breaking:** page content renders inside a `div.tessera-page`, so layout CSS that reaches page elements with a child selector such as `main > h1` stops matching. To upgrade, write it as `.tessera-page > h1`.
  
  Changing page moves focus to the new page's heading (its `h1`, or else its first heading), so screen readers announce the page. The browser tab title becomes "Page title – Course title".
- a684bcb: **Behavior change:** `performance` steps grade in order and compare as recorded text, so the right steps in a different order are now incorrect, and `3` matches a correct `'3'`. A custom widget should send steps in the order of its `correct` answer. A `numeric` correct with only `min` or `max` records as an open range (`5[:]`), not an exact value, and SCORM 1.2, which has no range syntax, leaves it out of the LMS record.
  
  A `performance` correct step answer can be a `min[:]max` range, and any decimal step answer inside it grades as correct. SCORM 1.2 leaves a correct answer holding a range out of the LMS record. In dev, a console warning flags a range with its minimum above its maximum (left out of the SCORM record) and a `[:]` answer that is not a valid range (graded as exact text).
- 432c4bb: **Behavior change:** every standalone question shows a Submit button, disabled until the answer is complete. MultipleChoice no longer checks the answer when an option is picked, nor Matching when the last pair is matched, so learners press Submit. Sorting shows its button from the start, and the FillInTheBlank and Sorting buttons read "Submit". Question results use the same top spacing in every widget.
  
  **Breaking:** the question widgets share new class names, so custom CSS aimed at the old ones stops applying. To upgrade, rename them:
  
  - `.tessera-fitb-check-btn` and `.tessera-sorting-check` → `.tessera-question-submit`. The `.tessera-sorting-actions` wrapper is gone.
  - `.tessera-fitb-review`, `.tessera-matching-review` and `.tessera-sorting-review` → `.tessera-question-review`.
  - `.tessera-fitb-result`, `.tessera-matching-result` and `.tessera-sorting-result` → `.tessera-question-result`.
  - `.tessera-fitb-feedback`, `.tessera-matching-feedback`, `.tessera-sorting-feedback` and `.tessera-mc-overall-feedback` → `.tessera-question-feedback`.
  - The `.tessera-fitb-input-wrapper` div is gone.

### Patch Changes

- 390351c: Screen readers now announce question feedback: focus moves to the result after submitting an answer, and back to the question on Try again.
- 4466114: Authoring guide and README corrections.
- 52706a8: - `@vitest/coverage-v8` 5.0.3 → 5.0.5
  - `jsdom` 30.1.2 → 30.1.3
  - `svelte-check` 4.7.6 → 4.7.7
  - `tsdown` 0.23.0 → 0.23.1
  - `vitest` 5.0.3 → 5.0.5
- 3e1c635: Matching is easier to use with a keyboard and a screen reader: each column is one Tab stop named by its heading, with arrow keys moving inside it. Items say what to choose next and which item they are matched with, and Matching announces when every pair is matched.
- 45a5439: Matching and Sorting buttons take their accessible name from their visible text, so screen reader and voice control users hear and say what they see. Both announce the pending selection and, once feedback shows, whether each match or placement is correct. Locked Matching items no longer offer to unmatch, and locked Sorting targets leave the tab order. Screen readers can reach the "return to deck" buttons on Sorting targets, and returning a card to the deck clears the selection and moves keyboard focus to it.
- a84641d: SCORM 1.2 and 2004 commit progress saves (bookmark, visited pages, `usePersistence`) and the session time at most every ten seconds while the page is visible, and right away once it is hidden. If the browser kills the page without `pagehide`, an LMS that keeps only committed values now resumes from the last progress save, not the last status change.
- 5d404f7: SCORM 1.2 and 2004 write the exit mode with every status commit, not only when the session ends. A page the browser kills without `pagehide` (iOS Safari in the background, a crash) now leaves the attempt suspended instead of exited normally.
- c4904d3: Internal: SCORM 2004 checks each interaction value against one table of rules per type. Recorded values and warnings are unchanged.
- 9cffba7: The default layout adds a "Skip to content" link as the first Tab stop. On narrow screens the closed sidebar is out of the Tab order, opening it moves focus into it and takes the page behind it out of the Tab order, and closing it returns focus to the menu button. The menu button shows the focus ring.
  Arrow keys change page only when no control has focus, and Escape closes the sidebar from anywhere outside a dialog.
- 107525f: `--tessera-success` and `--tessera-error` default to darker shades (`#147638`, `#b91c1c`) so quiz feedback text meets WCAG AA contrast (4.5:1), including on its tinted backgrounds.
  
  Matching pair badges use darker colors so their numbers meet AA contrast, including after submit, and no pair color matches the error color.

## 0.11.1

### Patch Changes

- 47bdeaa: `<FillInTheBlank>` given a single answer string no longer throws when it shows the correct answer.
  `tessera validate` checks a single answer string the same way as an answer list. It errors on a bare `answers` attribute, on `answers={undefined}`, and on answers that are all blank.
  The correct answer shown after a miss and reported to the LMS is trimmed and leaves out blank answers, matching the answers it grades against.
- 92c11f6: Custom `useQuestion` widgets that send labels as ids (`Strongly agree`) now record on strict SCORM LMSs. SCORM 2004 percent-encodes them (`Strongly%20agree`), and SCORM 1.2 converts likert values to letters, digits and underscores, as it already does for other ids. Built-in widgets are unaffected. A console warning names any two ids that would record as one, and any id cut to fit the 250-character limit.
  
  Grading counts a repeated choice or matching item once, and a repeated performance step no longer stands in for a missing one. On SCORM 2004, a value the LMS would reject is left out with a console warning instead of being refused, and validation flags Matching and Sorting lists over 36 items.
- a46ee53: SCORM 1.2 and 2004 now record the first part of an over-long interaction response instead of losing it when a strict LMS rejects it (under SCORM 2004: fill-in, long-fill-in, other and performance step answers). `tessera validate` warns about `<FillInTheBlank>` answers the LMS record leaves out: those over the length cap, and those past the 10th. A shorthand prop like `{src}` no longer hides a missing alt text, title or other required prop from `tessera validate`, and a prop written before a `{...spread}` counts as one the spread may replace.
- 3059e84: SCORM 1.2 now records answers to questions with more than 10 options, up to 36; strict LMSs such as SCORM Cloud rejected them before. Past 36, the answer is left out of the LMS record with a console warning (the result is still recorded), and `tessera validate` flags built-in questions with more than 36 options.
  
  Custom widgets: pass `options` (or `optionPairs` for matching) to `useQuestion()` so SCORM 1.2 can record each id. Without it, an id that is not one character from 0-9 or a-z logs a console warning, and an id missing from `options` is left out with one.
- 4ef1ad3: SCORM 1.2 records performance step answers as written, so a numeric answer keeps its sign and decimal point.
- a482370: SCORM 1.2 writes `lesson_status` once per commit, so the LMS no longer sees a brief `completed` before `failed`, on relaunch or when completion and a verdict arrive together.

## 0.11.0

### Minor Changes

- f778e22: A failing learner whose score can no longer change now reports `failed` on SCORM 1.2 instead of staying `incomplete`. Under `completion.mode: "quiz"`, a final failure ends the SCORM 1.2 or 2004 attempt with a normal exit, so the next launch starts a new attempt. cmi5 sends a final `failed` right away instead of holding it for session end. A `useQuestion` `score()` that returns a non-finite value now scores 0 instead of locking the question.

### Patch Changes

- b1387a6: - `@types/node` 26.6.4 → 26.6.5
  - `jsdom` 30.1.1 → 30.1.2
  - `scorm-again` 3.4.4 → 3.4.6
  - `svelte` 5.57.1 → 5.57.2
- 72ae198: - `vite` 8.3.2 → 8.3.4
- fef3a94: - `acorn` 8.18.0 → 8.19.0
- cf95867: New workspaces ignore exported packages (`*.zip`) in git, so SCORM, cmi5 and xAPI exports no longer get committed with the course.
  
  Existing workspaces: add `*.zip` to the workspace `.gitignore`.
- 9ae0ced: Internal change to how xAPI and cmi5 build their status statements. The statements sent are unchanged.

## 0.10.0

### Minor Changes

- f7a8d57: Questions keep their state when the learner returns to a page. A standalone question comes back submitted with its answer and retry count. A quiz comes back with the best attempt's answers, so its results can be reviewed. Custom widgets: pass `restore` to `useQuestion()` to show the saved answer. The dev console warns about a widget without it.
  
  **Behavior change:** returning to a page no longer starts a standalone question over. A correct answer stays locked, a wrong one stays submitted, and `maxRetries` counts across visits. A custom widget that renders no retry button needs one, shown on `canRetry` and calling `retry()`, or the learner cannot answer again.
  
  SCORM saves are written in ASCII, with every other character as a `\u` escape, so an LMS that stores non-ASCII text in less room than its limit cannot cut a save short. Such a character takes 6 bytes of the save.
  
  **Behavior change:** `useQuiz().restored` is now `true` only when the answers did not come back. A quiz shell that hides Review on `restored` needs no change. One that reads it to tell a saved result from a new one no longer can once the answers restore.
- 360e095: New workspaces no longer get a `CLAUDE.md`: agents read the root `AGENTS.md`. Claude Code reads it from v2.1.277, and only when no `CLAUDE.md`, `.claude/CLAUDE.md` or `CLAUDE.local.md` sits in the workspace or a folder above it. On an older version, or when scaffolding inside a project that has one of those files, add a `CLAUDE.md` containing `@AGENTS.md` to the workspace.
  
  Existing workspaces: Project notes now live in `AGENTS.md` only. Move any notes from `CLAUDE.md` into `AGENTS.md`, then delete `CLAUDE.md`, or replace its contents with `@AGENTS.md` if one of the cases above applies.
  
  The authoring guide is split so `AGENTS.md` holds what every task needs and points to reference files in `node_modules/tessera-learn/docs/` for hooks, recipes, scoring, xAPI and export.

### Patch Changes

- ca4ed74: `tessera export` now fails when a page, a `_meta.js`, `layout.svelte`, `quiz.svelte` or `course.runtime.js` is saved, added or removed while it runs. It used to package the changed file without validating it. The error names the files; run the export again. The build behind `tessera a11y` and `tessera check` fails the same way. A source that a `tessera.config.js` plugin writes in its `buildStart` hook is validated and packaged; one it writes from a later hook fails the export, and the error says so.
  
  `tessera a11y` and `tessera check` now scan the pages their build bundled. A page added as the audit started could be left out of the scan while the report counted every page as covered.
- f577dbd: The package READMEs and the scaffolded workspace files use the same wording as tesseralearn.dev. `tessera-learn` now ships its changelog, and the authoring guide tells your assistant to read it and apply what changed when it updates the framework.
- 324b797: xAPI and cmi5 `completed`, `passed`, `failed` and `scored` statements now carry the learner's total time across sessions, where they carried a stale value, `PT0S` in most courses. Under plain xAPI `terminated` carries the total too. When the saved state cannot be read, plain xAPI statements carry no duration and cmi5 ones carry the session's.

## 0.9.1

### Patch Changes

- 0e101f7: - `@types/node` 26.6.3 → 26.6.4
  - `@vitest/coverage-v8` 5.0.2 → 5.0.3
  - `scorm-again` 3.4.3 → 3.4.4
  - `vitest` 5.0.2 → 5.0.3
- 96b55cb: - `vite` 8.3.1 → 8.3.2
- 53a9a72: `tessera dev` now re-validates as you work, where it used to validate once at startup. It runs when a page or course file is saved, or when a page folder or an asset is added or removed. Errors print on each save, new warnings print once, and it says when the errors are resolved. The terminal is no longer cleared on reload, so the messages stay on screen.
  
  A dev server restart reports validation errors and no longer fails on them.
  
  A dangling or looping symlink under `pages/` is skipped instead of crashing validation, with a warning when it would have been part of the course.
- 047d649: Correct stale details in the authoring guide and package docs.
- 73984e4: `tessera export` now packages the `course.config.js` that passed validation, even if the file changes during the build. `tessera a11y` and `tessera check` scan with the `a11y` settings their build validated.
- 0014400: Internal test change only; no user-facing change.
- 5492bd2: On SCORM 1.2, a score below the pass mark now reports `lesson_status` `incomplete` until the course completes, then `failed`. LMSes read `failed` as a finished attempt, so a learner who could still raise their score was shown as completed and could be sent into a new attempt on relaunch. A failing learner who cannot complete, under `completion.mode: 'quiz'` or behind a failed `gatesProgress` quiz, stays `incomplete`.
- 9e37390: Closing a cmi5 or xAPI course while its saved state is still loading now sends `Terminated` with the session's duration and cancels the load, leaving the saved state and LMS statuses untouched.
  
  A resumed session's reported duration now counts from launch, like a new session's, so it includes the time spent connecting to the LMS and loading saved state.
- 6044306: In SCORM 1.2 and SCORM 2004, one write the LMS rejects no longer holds up the bookmark, suspend data, interactions and scores behind it for the rest of the session. A write rejected with a data-model or session-state error is logged and dropped without retrying. When the LMS rejects an interaction's id, that interaction is skipped and later interactions are still recorded. A write that fails while the course exits now logs the LMS error instead of failing silently.

## 0.9.0

### Minor Changes

- 62d8c6e: **Behavior change:** a standalone question answer that scores 100 can no longer be retried, so the built-in question widgets hide Try again after a correct answer. `canRetry` is false until a submit, and `reset()` after a submit counts toward `maxRetries`. A custom widget whose Try again button is gated on `q.correct === false` should gate it on `q.canRetry`, or the button does nothing once retries run out. The lock and the retry count reset when the widget remounts.
  
  **Behavior change:** `q.answer` holds only what was passed to `setAnswer()`, as in a quiz. A standalone submit no longer replaces it with the interaction's response.
  
  Calling `commit()` again with an unchanged answer no longer reports it again. `response()` may return `undefined` while unanswered: standalone `submit()` no-ops and a quiz scores the question incorrect.

### Patch Changes

- b4b77a6: Closing the course while an `xapi` actor resolver is still running now ends the LMS session instead of leaving the attempt open. `useXAPI()` returns `null` once the session has ended.
- bed906e: - `vite` 8.3.0 → 8.3.1
- bd96030: - `@sveltejs/vite-plugin-svelte` 7.3.0 → 7.3.1
- 514a607: - `@types/node` 26.6.2 → 26.6.3
  - `@vitest/coverage-v8` 5.0.0 → 5.0.2
  - `jsdom` 30.1.0 → 30.1.1
  - `scorm-again` 3.3.7 → 3.4.3
  - `vitest` 5.0.0 → 5.0.2
- eaa0674: Validation now catches more `course.config.js`, `_meta.js`, and `pageConfig` mistakes: an unknown `chrome` value, an `export`, `navigation`, `completion`, or `scoring` value other than an object or `null` (so `export: "scorm12"` no longer silently builds for web), a `_meta.js` `title` or `pages` of the wrong type (which used to crash the build), and a `pageConfig.quiz` that is not an object (so `quiz: true` no longer silently makes an ungraded quiz). `success: null` no longer crashes validation.
  
  A page listed twice in a `_meta.js` `pages` array now appears once in the course, with a warning, instead of twice. Re-exporting a course that shipped with a duplicate resets learners' saved progress.
  
  A default export that isn't a static object literal now says so, and messages that show a rejected value print it as written.

## 0.8.0

### Minor Changes

- 867e011: Learners can exit the course under an LMS: the default layout shows a confirmed **Exit course** button, and `useCourse()` adds `exit()` and `canExit` for custom layouts. Exiting saves progress, ends the LMS session, and returns to the cmi5 `returnURL` or shows a "Session ended" screen. A `usePersistence()` value that is not JSON-serializable logs a warning and is left out of the save instead of costing the whole save. `useXAPI().sendStatement()` rejects a statement that is not JSON-serializable instead of stalling every later send.
- d3a1e84: **Breaking:** the `progress` a custom `canAccess` receives no longer has the internal `manuallyCompleted`, `gradedScoreDecided`, `passScore`, `unlistedUnanswered`, `replay`, `restoreQuiz` and `restoreUnanswered` members. Read `completionStatus`, `successStatus` and `reportedScore` instead.
  
  A corrupted value in saved progress is repaired or dropped on resume instead of discarding the whole save.
  
  Prev is disabled when the previous page is locked, and a standalone question's `score()` is clamped to 0–100.
- 903ee98: **Breaking:** `tessera-learn` now needs `svelte` 5.57.0 or later. To upgrade, run `pnpm add -D svelte@^5.57.0`. The `TESSERA_NAV`, `TESSERA_ADAPTER`, `TESSERA_PAGE`, `TESSERA_IN_PAGE` and `TESSERA_USER_STATE` keys are no longer exported from `tessera-learn/runtime/contexts`, and `getContext('tessera-nav')` and the other `'tessera-*'` string keys now return `undefined`. Read these contexts through the hooks instead.

### Patch Changes

- f91a78f: `runAudit` now fully closes its preview server, so it no longer leaves a SIGTERM handler behind that can exit the calling process.
- 261c19f: An xAPI launch whose `auth` parameter carries no credential now fails at launch instead of sending unauthenticated requests. SCORM API discovery no longer stops at a same-named global that isn't the LMS API, such as an element with `id="API"`, or at a cross-origin frame in the chain. It searches the course's own frame chain before the opener's, and finds an API on the window that opened an LMS popup when the course runs in a frame inside that popup.
- 3a03e5c: A course restored from the browser's back/forward cache under an LMS now shows "Session ended" instead of running on untracked, so cmi5 and xAPI no longer lose the Completed, Passed/Failed, and Scored statements for work done there.
  
  A restored course without an LMS now saves its progress again when the learner leaves and no longer counts the time spent in the back/forward cache. After any restore, `xapi:` destinations no longer send as if the page were closing.
- 61997ef: The optional `playwright` and `@axe-core/playwright` peer ranges are capped at their current major versions (`^1.40.0`, `^4.0.0`), so an untested major version gets a peer warning.
- 3e8a482: A course inside a folder whose name contains `node_modules` or `virtual:` (such as `node_modules-demo/`) no longer skips the undefined-import build error and Svelte a11y warnings. Only a `node_modules` folder inside the project marks a file as a dependency.
  
  Svelte a11y warnings from a build run at the workspace root (`pnpm export <course>`) now show course-relative paths, and `$shared` components are no longer reported or gated as course files, matching a build run from the course folder.
- 5d21656: `Image`, `MultipleChoice`, `FillInTheBlank`, `Matching`, `Sorting` and `Sidebar` now declare their prop types, so TypeScript and svelte-check no longer require optional props such as `alt` on a decorative image, `id`, `graded`, `maxRetries` or `onclose`.
  
  Internal test cleanup: unit tests now reset mocks, undo spies, stubbed globals and env vars, and remove temp dirs automatically, and `pnpm check` type-checks them. Removes test-only runtime code: the `__resetUseCompletionWarning`, `__warnUnsubmittedQuiz` and `__warnEmptyQuiz` exports from `runtime/hooks.svelte`, and the xAPI publisher's fallback for a `fetch` result that is not a `Response`.
- c6081d4: A cmi5 launch with a relative `endpoint` fails before spending the single-use fetch URL, instead of sending the auth token to the course's own host, and a fetched token that includes the `Basic ` scheme fails before any LRS request. cmi5 and xAPI name the `endpoint` launch parameter in the error. cmi5 launches fetch `LMS.LaunchData` and learner preferences in parallel.

## 0.7.0

### Minor Changes

- dc3ed30: **Breaking:** `tessera dev`, `new` and `duplicate` now reject flags and extra arguments they used to ignore. To upgrade, remove them from any scripts that call these commands.
  
  Every `tessera` subcommand now parses arguments the same way: `--help` works on all of them and prints the full command list, flags can come before or after the course name and accept `--flag=value`, and unknown flags, missing arguments and extra arguments are rejected with the same `[tessera <command>]` prefix.
- 31909ea: **Breaking:** each xAPI destination with its own endpoint now needs a unique `id`. To upgrade, add one to each. Custom page access rules (`canAccess`) and xAPI `auth`/`actor` resolvers now go in a new optional `course.runtime.js` as named exports, with resolvers keyed by that `id`. Functions in `course.config.js` never worked, and validation now names them and points at `course.runtime.js`. The authoring guide (`node_modules/tessera-learn/AGENTS.md`) has examples under "Custom access rules" and "Custom xAPI statements".
- dd6e7ee: **Behavior change:** a score that drops later no longer takes back a completion or a `passed` the LMS already has, and once the learner passes, the LMS keeps their best score. cmi5 holds a Failed until the session ends, so a retake that passes in the same session sends only Passed.
- dd6e7ee: **Behavior change:** under `completion.mode: "quiz"` with a quiz verdict, SCORM packages declare `scoring.passingScore` in `imsmanifest.xml`, so the LMS judges pass/fail from the score without an admin entering a pass mark. SCORM 1.2 declares it as `adlcp:masteryscore`, which the LMS can use to set `lesson_status` itself. SCORM 2004 declares it as the primary objective's `minNormalizedMeasure` with `satisfiedByMeasure`, so the LMS takes satisfaction from `cmi.score.scaled`. cmi5 now declares `masteryScore` only in the same case, so Passed and Failed statements in other courses keep their score instead of being sent without it.
- d4531bd: Add `pageConfig.required` (default `true`). A graded page with `required: false` stays out of the course score until the learner takes it, instead of counting as 0. `completion.mode: "quiz"` needs at least one required graded page.
- a89bed2: **Behavior change:** SCORM 1.2 courses take the pass mark from `cmi.student_data.mastery_score` when the LMS supplies one, overriding `scoring.passingScore`, as SCORM 2004 and cmi5 already do. If an admin set a mastery score for the course in the LMS, clear it or make it match `scoring.passingScore`. A malformed LMS mastery score, including a cmi5 `LMS.LaunchData` `masteryScore`, logs a warning and is ignored.
  
  A whitespace-only SCORM 2004 `cmi.scaled_passing_score` no longer sets the pass mark to 0, and a negative one, which SCORM 2004 allows, now sets it to 0 instead of being ignored.
  
  An LMS pass mark such as 55 no longer lands a fraction above the mark, so a learner who scores exactly the mark passes.
- dd6e7ee: **Behavior change:** a page of standalone graded questions now counts as complete and scored once every graded question on it is answered, including built-in ones not yet revealed, rather than after the first.
- 22059a7: Add a `success` block that sets what makes a course passed, independently of what `completion.mode` makes it complete. `success.from` is `"quiz"`, `"fixed"` (with `status`) or `"none"`; omit it and `completion.mode` supplies the verdict. `requireSuccessStatus` stays as an alias for the manual plus fixed case.
  
  **Behavior change:** `passed` now waits for the course to complete, in every standard; `failed` is still reported as soon as the score is final. A learner who passed an early quiz in a percentage course used to be reported `passed` while the course was incomplete, which a SCORM 1.2 LMS grants credit for.
  
  **Behavior change:** cmi5 `moveOn` is `CompletedAndPassed` whenever the course is sure to send a verdict: a quiz verdict with at least one required graded page, or a fixed status, including a manual course with `requireSuccessStatus`. It used to be `CompletedAndPassed` only under `completion.mode: "quiz"`. In a percentage course, a learner who fails no longer satisfies the AU, as SCORM already did, and under `requireSuccessStatus: "failed"` no learner does. If the verdict should not gate credit, set `success: { from: "none" }`.
- 484d9ab: **Behavior change:** quiz, page and course scores are now kept to 2 decimal places, and pass/fail is judged on the same score the LMS is sent. Quiz scores were rounded to whole numbers, so 2 of 3 correct scored 67 and met a pass mark of 67; it now scores 66.67 and fails. If a single quiz is the whole course score, lower a whole-number `scoring.passingScore` by 0.5 (67 to 66.5) to pass the same scores as before. Averages across pages were already judged unrounded, so leave the pass mark alone for those. A course average of 69.67 against a pass mark of 70 now reports 69.67 with `failed`, instead of 70 with `failed`.

### Patch Changes

- 82f3bf0: cmi5 and xAPI builds, and any build with an explicit xAPI destination, now bundle only their own adapter.
  
  An explicit xAPI destination whose learner actor can't be derived from the SCORM LMS is skipped with a warning that says why, instead of failing on a missing `xapi.actor`.
  
  In dev without launch parameters, a send to a cmi5 or xAPI explicit destination with no actor now fails with an error, as it already did under SCORM, instead of the destination being skipped.
- 929a7a4: Export packages the configured `build.outDir` instead of always `dist/`, and a build now fails if `outDir` is or contains the project root.
- dd6e7ee: `course.config.js` validation rejects `NaN` for `scoring.passingScore` and `completion.percentageThreshold`.
- 5a56290: - `vite` 8.2.2 → 8.3.0
- 9b4cc82: - `@types/node` 26.4.1 → 26.6.2
  - `@vitest/coverage-v8` 4.1.11 → 5.0.0
  - `jsdom` 30.0.1 → 30.1.0
  - `scorm-again` 3.3.2 → 3.3.7
  - `svelte` 5.57.0 → 5.57.1
  - `vitest` 4.1.11 → 5.0.0
- 037a703: The build-time suspend-data warning now covers SCORM 2004, and suspend-data advice lists every larger-limit standard.
- dd6e7ee: `tesseraPlugin()` throws on an unknown `standardOverride` instead of reporting it as a validation error.
- 0e85421: cmi5 and xAPI courses now send Terminated and pending statements when the course closes, and download or mailto links no longer end the session.
- dd6e7ee: `tessera validate` warns on unknown `pageConfig` and `quiz` fields and on graded questions split across `{#if}`, `{#each}` or `{#await}` branches. It no longer flags `id="q-{i}"` as a duplicate, checks a page's own component as the built-in it shares a name with, or treats import text in the markup as an import.
- 6b2068a: In dev, the page manifest reloads only when a change under `pages/` alters it, and adding or removing a stylesheet in `styles/` reloads. Edits to pages, stylesheets, `layout.svelte`, `quiz.svelte` and `course.runtime.js` stay on HMR.

## 0.6.0

### Minor Changes

- 8f06aab: New `useCourse()` hook and new `useQuiz()`, `useNavigation()`, and `useProgress()` fields let custom layouts and quiz shells do everything the built-ins do. `branding.logo` now accepts `$assets/` paths.
- 04f8aef: Breaking: only pages declaring `graded: true` or `quiz: { graded: true }` count toward the course score, so add `graded: true` to any page with graded standalone questions; `tessera dev` throws on one that is missing it.
- a2ec08a: Pages using the legacy `<script context="module">` now fail validation; use `<script module>`.
- ca11cb0: Resume state saved by an older runtime is no longer restored; learners mid-course start fresh after upgrading.
- 312deab: Expose the course-wide `gradedScore` and the effective `passingScore` on `useProgress()`, so a summary page can show the same score the LMS is sent. An LMS masteryScore override now reaches every reader of the pass threshold, including a custom layout.
- 3553e98: Track every gradable page in one progress map, and replace `useProgress().quizScores` with `quizScore(pageIndex)`. Breaking: saved state from earlier versions is discarded on resume.
- a53121f: Read a page's own score with `useProgress().pageScore()`, including pages whose graded questions are standalone; an ungraded practice quiz no longer counts toward `gradedScore`.
- 153aa7b: Honour per-question `weight` for standalone graded questions, not just inside a quiz
- 890e388: Weight graded pages against each other in the course score with `pageConfig.weight` and `pageConfig.graded`.

### Patch Changes

- 4f3bcea: - `@types/node` 26.4.0 → 26.4.1
  - `scorm-again` 3.3.0 → 3.3.2
  - `tsdown` 0.22.14 → 0.23.0
- 999b3aa: `tessera export` fails without packaging when a namespace import in course code reads an export that doesn't exist.
- 4085ca5: A `graded: true` page completes once a graded question on it is answered, not on view, in both `completion.mode: "percentage"` and `navigation.mode: "sequential"`; the built-in question components take a `graded` prop so a standalone question can count; `tessera validate` warns when such a page has no graded question, and errors when nothing on it can be scored.
- 3f3da84: The LMS gets no course score or passed/failed until every graded page has a score or the course is complete, and from then on both follow the score, even across a resume.
- 952d4c3: Inline the quiz feedback and retry policy into the engine and drop three quiz events nothing listened for.
- b6b29ab: Trim the quiz engine's internals: the index-keyed methods no longer appear in the shipped types, question handles come fully formed from the engine, and `useQuestion` warns when standalone-only options are set inside a quiz.
- 715a4bb: Quiz scores now reach progress directly instead of riding a DOM event, so `useQuiz()` no longer needs a host element and the built-in `<Quiz>` no longer dispatches `tessera-quiz-complete`.
- be6bf66: Ungraded practice questions no longer drag down the score of the page they sit on, or the score reported to the LMS.

## 0.5.2

### Patch Changes

- c2985c8: chore(deps): bump vite from 8.2.1 to 8.2.2
- b16dde8: chore(deps-dev): bump @types/node from 26.2.0 to 26.4.0 and svelte from 5.56.10 to 5.57.0
- f042e8a: Skip export packaging and the asset copy when the build fails, including a failed `build --watch` rebuild, so a failed run leaves the previous zip in place.
- d718691: Percentage completion no longer counts a quiz page until its quiz is submitted.
- e377126: Persist state changed during adapter init instead of dropping it.
- 86c8cf5: Persist quiz attempts and results across sessions, recording the best attempt rather than the last, and load xAPI/cmi5 resume state separately from adapter init so an unreachable State API costs the bookmark rather than the launch.
- 8286c09: Fix fill-in-the-blank answers with surrounding whitespace showing as correct while scoring as wrong, make question widgets read correctness from the runtime instead of recomputing it, and fix standalone fill-in-the-blank, matching, and sorting questions that could not be submitted.
- 33514c9: The built-in quiz shell now renders page content instead of hiding it along with the question widgets.
- c89a1e2: Report a quiz answer when it becomes final (immediate-mode reveal, or submit) rather than on the option click, gate submit on every answer being fully built, and label the quiz nav buttons for what the click does. An abandoned attempt in review/never mode now leaves no interaction records, and standalone `useQuestion` reports `answerComplete: false` until an answer is set.
- dafad66: Give each quiz page its own quiz shell. Adjacent quiz pages previously shared one engine, so the second page inherited the first page's submitted state, config and questions.
- 0288f2b: Fix the quiz submit guard order, the results pass label, and duplicate question ids.
- fa45a57: Reject a saved resume document that can't be restored faithfully, so a partially-applied restore can't report a bogus completion to the LMS
- 97e11b4: Report fill-in correct responses faithfully: one pattern per acceptable answer, a `{case_matters=true}` prefix on each SCORM 2004 and xAPI pattern, and the SCORM RTE pattern caps applied only where they exist.
- 7157199: Re-derive course completion and success status when a standalone question rescores.
- 906ff51: Validate the plugin's `standardOverride` option against the allowed export standards.
- 172ecb8: Reshape Person-shaped xAPI/cmi5 launch actors into a valid Agent instead of forwarding them to the LRS.
  Reject a non-`Agent` `objectType` on a static `xapi.actor` at build time.
  Fail the launch with a launch-parameter error when the LMS actor has no usable IFI, instead of a misleading `xapi.actor` config error.
- e02e8fc: Treat `xapi.endpoint: 'lms'` as an ignored entry with a build warning under scorm12/scorm2004/web, and skip the xAPI runtime when it is the only entry, so one course config exports to every standard.
- 54f1b21: Send an xAPI `scored` statement when the score changes without a Passed/Failed to carry it.

## 0.5.1

### Patch Changes

- 15357a3: chore(deps): bump acorn from 8.17.0 to 8.18.0
  
  `tessera-learn`:
  
  - `acorn` 8.17.0 → 8.18.0
- c7063dd: chore(deps): bump vite from 8.1.5 to 8.2.1
  
  `tessera-learn`:
  
  - `vite` 8.1.5 → 8.2.1
- 541e37d: chore(deps): bump @sveltejs/acorn-typescript from 1.0.11 to 1.0.13
  
  `tessera-learn`:
  
  - `@sveltejs/acorn-typescript` 1.0.11 → 1.0.13
- a90dd4c: chore(deps): bump @sveltejs/vite-plugin-svelte from 7.2.0 to 7.3.0
  
  `tessera-learn`:
  
  - `@sveltejs/vite-plugin-svelte` 7.2.0 → 7.3.0
- 133f208: chore(deps-dev): bump the dev-dependencies group across 1 directory with 15 updates
  
  `create-tessera`:
  
  - `@types/node` 26.1.1 → 26.2.0
  - `@vitest/coverage-v8` 4.1.10 → 4.1.11
  - `vitest` 4.1.10 → 4.1.11
  
  `tessera-learn`:
  
  - `@types/node` 26.1.1 → 26.2.0
  - `@vitest/coverage-v8` 4.1.10 → 4.1.11
  - `jsdom` 29.0.1 → 30.0.1
  - `scorm-again` 3.2.0 → 3.3.0
  - `svelte-check` 4.7.3 → 4.7.6
  - `svelte` 5.56.8 → 5.56.10
  - `vitest` 4.1.10 → 4.1.11
- 22158ad: Cover SCORM 2004 `total_time` accumulation across a relaunch in the conformance suite.
- 77a8bd3: Correct stale commands, paths, and links in the package docs.

## 0.5.0

### Minor Changes

- 9d7ec59: `svelte` is now a peer dependency (`^5.56.0`) rather than a direct dependency, so a project resolves exactly one copy. Scaffolded projects already declare it; others need `pnpm add -D svelte`.

### Patch Changes

- 3c16807: chore(deps-dev): bump the dev-dependencies group across 1 directory with 9 updates

  `create-tessera`:

  - `tsdown` 0.22.9 → 0.22.14

  `tessera-learn`:

  - `scorm-again` 3.0.5 → 3.2.0
  - `svelte` 5.56.6 → 5.56.8
  - `tsdown` 0.22.9 → 0.22.14

  `scorm-again` 3.1.0 corrected the SCORM 1.2 out-of-range score error to 405 (407 is not in the 1.2 RTE error table), so the conformance test asserts 405.

- a6c32a3: Remove redundant internal indirection; WriteQueue now warns on final-retry throws.

## 0.4.3

### Patch Changes

- 4243160: chore(deps): bump @sveltejs/vite-plugin-svelte from 7.1.2 to 7.2.0
- d407370: chore(deps): bump @sveltejs/acorn-typescript from 1.0.10 to 1.0.11
- 8b7cf3e: chore(deps): bump vite from 8.1.3 to 8.1.5
- 0e8a9d2: chore(deps): bump svelte from 5.56.4 to 5.56.6
- d970ea7: chore(deps-dev): bump the dev-dependencies group across 1 directory with 9 updates

  `create-tessera`:

  - `@types/node` 26.1.0 → 26.1.1
  - `@vitest/coverage-v8` 4.1.9 → 4.1.10
  - `tsdown` 0.22.3 → 0.22.9
  - `vitest` 4.1.9 → 4.1.10

  `tessera-learn`:

  - `@types/node` 26.1.0 → 26.1.1
  - `@vitest/coverage-v8` 4.1.9 → 4.1.10
  - `svelte-check` 4.7.1 → 4.7.3
  - `tsdown` 0.22.3 → 0.22.9
  - `vitest` 4.1.9 → 4.1.10

## 0.4.2

### Patch Changes

- 4c8e174: chore(deps-dev): bump @types/node from 26.0.1 to 26.1.0
- fb5f09b: chore(deps): bump vite from 8.1.0 to 8.1.3

## 0.4.1

### Patch Changes

- 799edea: chore(deps-dev): bump the dev-dependencies group with 9 updates

  - `@axe-core/playwright` 4.11.3 → 4.12.1
  - `@playwright/test` 1.61.0 → 1.61.1
  - `eslint` 10.5.0 → 10.6.0
  - `eslint-plugin-svelte` 3.19.0 → 3.20.0
  - `globals` 17.6.0 → 17.7.0
  - `prettier` 3.8.4 → 3.8.5
  - `typescript-eslint` 8.61.1 → 8.62.0
  - `@types/node` 26.0.0 → 26.0.1
  - `svelte-check` 4.6.0 → 4.7.1

- 799edea: chore(deps): bump svelte from 5.56.3 to 5.56.4
- 799edea: chore(deps): bump vite from 8.0.16 to 8.1.0

## 0.4.0

### Minor Changes

- db4c3a3: Add `--standard <web|scorm12|scorm2004|cmi5|xapi>` to `tessera export` and `tessera validate` to override `course.config.js` export.standard for a single build.
- 208cfc1: Add a `resume: 'auto' | 'never'` option; `'auto'` discards saved progress when the page structure changed.

### Patch Changes

- c54a2e0: Centralize export-standard resolution behind a single `readResolvedConfig` helper (no user-facing change).
- 9f28e18: Internal refactor of the SCORM adapters and xAPI publisher; no behavior change.
- 71205a0: Internal refactor of the project validator to a single diagnostics collector; no behavior change.

## 0.3.0

### Minor Changes

- dd0da8d: Add a generated course `id` that uniquely keys web localStorage and the cmi5/xAPI activity id, with a page-structure fingerprint so reorders don't restore stale state.
- fa546cc: Add xAPI 1.0.3 (`export.standard: 'xapi'`) as a plain Tin Can launch package.

### Patch Changes

- e82ffe5: Add `export.csp` to extend the web-export Content-Security-Policy per-directive (or `false` to disable it).
- 5d495af: Fix non-ASCII course/page titles shipping as mojibake, add a baseline CSP to web exports, and trim a syscall per file in export packaging.
- e7a2794: Share one fail-loud LMS error across the runtime and build-time adapter selectors, and cache JS-module parses in the build pipeline.
- 385f41e: Fix sidebar section collapse and the "Untitled Course" fallback for empty titles, trim empty keys from suspend_data, and pin scaffolded workspaces to pnpm 11.5.2.

## 0.2.3

### Patch Changes

- 8325e6f: `tessera a11y`/`tessera check` always rebuild before auditing (the `--build` flag is removed), and `tessera validate`'s accessibility tip now points at the working `pnpm a11y <course>` command.
- 6ace627: Condense the course authoring guide for tighter LLM context without dropping any contract detail.
- cd6595c: Declare publish provenance via `publishConfig` so it survives the pnpm 11 upgrade.

## 0.2.2

### Patch Changes

- 663357a: `tessera a11y` / `tessera check` now auto-install Chromium for Playwright on first use instead of failing with a manual instruction.
- fc41b00: a11y audit now reports which element triggered each violation: `a11y-report.json` records the selector, HTML, and axe's failure summary per node, and the console output lists the offending selector and failure summary.
- ba866d1: Rewrite the course authoring guide (`AGENTS.md`) into a procedural, LLM-facing instruction set — converting prose to rules/tables and trimming runtime-internal reference that authors never write.
- 701a18d: Internal refactor with no author-facing changes: the four question widgets now share a `QuestionShell` component for their standalone-vs-quiz render, and the LMS adapter labels and cmi5 context builder were de-duplicated.
- 7978096: A course directory under `courses/` that has a `pages/` folder but is missing its `course.config.js` is now reported as skipped when listing the workspace's courses, instead of being silently dropped.

## 0.2.1

### Patch Changes

- 1ddd286: `tessera a11y` now audits every page of a course that uses a custom `layout.svelte`, instead of silently scanning only the entry page and reporting a pass. A page that fails to load at runtime is flagged in the report and fails the audit, rather than being scanned as an accessible error screen.
- eac739d: Scaffolded root scripts now pass through to the CLI (`tessera dev`) instead of hardcoding the seed course. `pnpm dev <course>` runs the course you name, and a bare `pnpm dev` lists the available courses rather than silently running the seed.

## 0.2.0

### Minor Changes

- a60b5bb: **Workspaces: one project, many courses.** `npm create tessera` now scaffolds a _workspace_ — a single package that holds many courses under `courses/<name>/`, sharing one `node_modules` and a `shared/` design system imported as `$shared` (resolved in dev, bundled into each export). Every course still exports independently to its own SCORM 1.2 / SCORM 2004 4e / cmi5 / web package.
  - `tessera new <name>` stamps a new course; `tessera duplicate <source> <new>` copies an existing one verbatim (config and title included).
  - `dev` / `export` / `validate` / `a11y` / `check` take an optional course name (`tessera dev <name>`), or run bare from inside a course folder; a bare command at the workspace root lists the available courses instead of guessing.

  **Breaking:** the standalone single-course layout is no longer scaffolded or supported — the workspace is the only shape going forward. Pre-1.0, so this ships as a `minor` (0.x).

### Patch Changes

- 5f18964: Correct the `tessera` CLI's invocation hints and docs for a project-local bin, and add an `a11y` script to scaffolded projects (`pnpm a11y`).

## 0.1.0

### Minor Changes

- 8ff7039: The `tessera-validate` and `tessera-a11y` binaries are now one `tessera` CLI with `validate`, `a11y`, and `check` subcommands; new projects are set up for pnpm (run `pnpm exec playwright install chromium` once to enable the browser-backed `check`/`a11y` audit).
- 09314ec: The `tessera` CLI now owns the build — `tessera dev` / `tessera export` run Vite programmatically, so scaffolded projects no longer carry `vite.config.js` or a `vite` devDependency (add an optional `tessera.config.js` to customise), and the `create-tessera upgrade` command is gone (update a course with `pnpm add tessera-learn@latest`). The authoring guide now ships inside `tessera-learn` at `node_modules/tessera-learn/AGENTS.md`, with `CLAUDE.md` / `AGENTS.md` pointer stubs in scaffolded projects.

  **Migrating a project scaffolded before this release:** swap the npm scripts to `tessera dev` / `tessera export` / `tessera validate` / `tessera check`, drop `vite` and `@sveltejs/vite-plugin-svelte` from `devDependencies`, and delete `vite.config.js`.

### Patch Changes

- df7b48b: Fix flat-shape courses (`.svelte` pages directly inside a section directory) rendering no pages: manifest generation and validation now share one page walker.
- 9020eeb: The build-time validator now catches cases the old regex scanner skipped — components carrying a `:` directive (`class:`/`bind:`/`transition:`) and unparseable Svelte — and no longer false-matches commented-out or string-embedded tags.
- Internal: dependency bumps (including Svelte 5.56), test hardening and dedup, runtime refactors, a doc-anchor fix, and CodeQL/CI cleanup — no API or behavior changes.

## 0.0.13

### Patch Changes

- 1edf88f: **Accessibility checker** — a three-tier system for catching a11y issues, plus the component and config changes to support it.
  - **Components.** `Image` now requires either `alt` or the new `decorative` flag (was silently optional). `Video`/`Audio` require a `title` and accept `tracks` (rendered as `<track>`) and a `transcript` disclosure. A new top-level `language` config field (BCP-47, default `'en'`) sets `<html lang>`.
  - **Static analyzer** (build + dev, no new deps). Routes Svelte's `a11y_*` compiler warnings through the validation reporter, plus tessera-specific rules for missing alt/title/captions, empty question labels, skipped heading levels, low `primaryColor` contrast, and malformed `language` tags.
  - **Runtime auditor.** New `tessera-a11y` bin runs Playwright + axe-core over a built course, writes `a11y-report.json`, and exits non-zero above an impact threshold (default `serious`). Playwright and `@axe-core/playwright` are optional.
  - **Config.** New `a11y` block: `level` (`warn`/`error`), `standard` (axe ruleset tags), and `ignore` (per-rule escape hatch).
  - **Scaffold.** New courses ship `language: 'en'` and a reserved `accessibility-check` script (→ `tessera-a11y`); `upgrade` adds it to existing projects.
  - **Fix.** `$assets/` references with a Vite query suffix (`?raw`, `?url`) are no longer mis-reported as missing.

- 64bc37c: Fix correctness issues surfaced by new static analysis: four unhandled promises in async LMS/runtime work (cmi5 State PUT, the write-queue flush, ZIP finalize, page prefetch) are now explicitly fire-and-forget (behavior unchanged); cmi5 launch-parameter errors attach the underlying error via `cause`; and `<AccordionItem>` derives its element ids from `$props.id()` instead of a module-level counter. Also adds monorepo type-checking, ESLint, and Prettier (internal tooling). No public API change.

- 4e69ce8: Internal: extract `QuizEngine` from the `useQuiz` closure into a standalone, DOM-free class. No public API or behavior change.
- cc638d6: Close build-time validation gaps so authors get a diagnostic instead of silent misbehavior:
  - **`quiz.feedbackMode` / `quiz.retryMode`** — enum-checked; catches typos that previously fell through to the default.
  - **`title`** — warns when missing or empty, errors when non-string.
  - **Question `weight`** — warns when ignored or coerced; errors on a non-finite value that would make the score `NaN`.
  - **Question `id` (SCORM 1.2)** — warns when sanitization would rewrite it, errors on a post-sanitization collision.
  - **`MultipleChoice.optionFeedback`** — warns when it has more entries than `options`.
  - **`scoring.passingScore`** — warns when `completion.mode: "quiz"` leaves it at the implicit default (70%).
  - **`branding`** — warns on a malformed `logo`, `primaryColor`, or `fontFamily`.
  - **Empty sections** — warns when a section contributes no pages.

## 0.0.11

### Patch Changes

- 909863b: - **Standalone graded questions now count toward the LMS score.** A course graded entirely through standalone `useQuestion({ graded: true })` previously reported `success_status` but never called `adapter.setScore`, leaving `cmi.score.raw` unset; the score and success status could also disagree when both quizzes and standalone questions existed. Both are now derived from one source (`ProgressState.gradedScore()`), and the score-reporting effect commits only when the rounded score actually changes — so page turns no longer re-issue redundant `setScore` / `setDuration` / `commit()` round-trips.
  - **Consistent `$assets/` resolution in media components.** `Image`, `Audio`, and `Video` now resolve `src` through the shared `resolveAsset()` helper using one document-relative `./assets/` form that works at the domain root, under an LMS subpath, and over `file://`. Previously `Image` used a root-relative `/assets/` prefix and `Audio` / `Video` emitted the literal `$assets/` URL unresolved. A missing/empty `src` renders an empty `<source>` instead of throwing.

  - **Framework bundle emitted to `dist/tessera/`.** Vite's hashed JS/CSS chunks now live in `dist/tessera/`, leaving `dist/assets/` for user media only, so a host can apply an immutable long-cache rule to the bundle without risking stale media. No author-facing change — courses keep referencing media via `$assets/...`.

  Also includes a series of internal refactors (config read/parse, shared validation/auth-credential rules, adapter cleanup, plugin restructuring) with no change to runtime behavior.

## 0.0.10

### Patch Changes

- - **Smaller bundle for non-LMS courses.** Component CSS is now extracted and code-split alongside its JS chunks rather than injected at runtime; per-component styles for Carousel/Video/Audio/Matching/Sorting/FillInTheBlank no longer ship in the entry chunk. The package declares `"sideEffects": ["**/*.css"]` so Rollup can tree-shake unused component re-exports from a `bare`-template course.

  - **Selected LMS adapter only.** A `web` course no longer ships SCORM 1.2 + SCORM 2004 + cmi5 adapters and their dialect tables. The plugin emits only the adapter matching `export.standard`; dev mode still falls back to `WebAdapter` when the LMS API is unreachable.

  - **xAPI client gate.** When the build targets `web` / `scorm12` / `scorm2004` with no `xapi:` config, the entire `xapi/` subtree (publisher, validation, client, agent-rules, derive-actor, version, uuid, types) drops from the bundle. cmi5 keeps the real client because its adapter shares the publisher queue.

  - **First page chunk preloaded.** The plugin emits a `<link rel="modulepreload">` for the first page's chunk so the browser fetches it in parallel with the entry rather than waiting for the entry to mount.

  - **No flash-of-blank on cached navigation.** The outgoing page stays mounted until the next module resolves; `PageComponent`, `pageContext.quiz`, and `pageError` no longer flip synchronously before the await. Cached navigations swap in place.

  - **Next page prefetched.** After each `loadPage` resolves, `requestIdleCallback` warms the next reachable chunk. `pointerenter` / `focusin` on the Next button and sidebar links cover sub-100ms intent for mouse, stylus, and keyboard users.

  - **Runtime micro-perf.** `parseColor` replaces its DOM-insertion trick with canvas normalization (no forced style recalc on first paint). Quiz `feedbackShown` / `lockedCorrect` use `SvelteSet` so revealing one question only re-runs consumers reading that specific index. The navigation locked-page set is deduped by membership so consumers don't re-run when contents are unchanged.

## 0.0.9

### Patch Changes

- **Per-question `q.commit()` for widget-driven LMS writes.** New method on the `Question` handle: widgets signal a final answer and the interaction is reported then, not batched at submit. `useQuiz().submit()` still flushes any uncommitted question as a safety net. Idempotent. A learner closing the tab after the last commit now gets credit; previously the unsent batch was lost.

- **Adaptive interaction-id encoding per export.** Authors pass readable identifiers alongside the full option list (`options` for choice/sequencing, `optionPairs` for matching). cmi5 and SCORM 2004 ship the names through unchanged; SCORM 1.2 maps each name to its `options` index so SCORM Cloud's strict validator accepts it. Omit `options` and SCORM 1.2 falls back to slugging the literal identifier.

- **SCORM 1.2 strict-validator parity.** Interaction `id`s slug to `CMIIdentifier` (`q-1` → `q_1`). Field write order now matches the spec (`id` → `type` → `correct_responses.0.pattern` → `student_response` → `result` → `time`) — SCORM Cloud rejects `student_response` with a misleading type error if the pattern isn't declared first. choice/sequencing/matching responses are brace-wrapped per §3.4.7.7.5.

- **cmi5 resume safety.** The adapter seeds its lifecycle state from saved state at restore time so the LMS isn't re-spammed with Completed/Passed/Failed (and 403'd) on resume. Passed/Failed still re-emit on a real status transition.

- **cmi5 fetch-URL error handling.** When the LMS fetch URL responds with the spec-defined `{"error-code":...,"error-text":...}` shape (§8.2.3), `adapter.init()` throws with that code/text instead of stuffing the JSON blob into the `Basic` credential and 400-spamming the LRS.

- **Unified `Question` model across `useQuestion` and `useQuiz`.** Both hooks now traffic in the same per-question handle — no `getContext('tessera-quiz')`, no index tracking. New fields: `locked`, `isLockedCorrect`, `render`.

- **Empty-quiz warning suppressed when the page imports a custom widget.** Static analysis can't see widget registration through `useQuestion` in a custom component, so the runtime warning was a false positive in that case.

- **Vite dep-optimizer self-exclusion.** Prevents the plugin from pre-bundling itself when used inside the framework workspace.

## 0.0.8

### Patch Changes

- **Empty-quiz warning is now dev-only.** The `useQuiz` runtime warning about zero registered questions no longer runs in production builds — it is gated on `import.meta.env.DEV` so it only fires during development.

## 0.0.7

### Patch Changes

- **`tessera-validate` CLI.** New standalone bin that runs the project validation checks outside a dev server or build — a fast, scriptable feedback loop for authoring tools and agents. Prints errors/warnings and exits non-zero on errors.

- **Question-component and quiz-config validation.** Static checks now inspect `MultipleChoice` / `FillInTheBlank` / `Matching` / `Sorting` props — required props, correct-index ranges, parallel-array consistency, pair/answer shapes, and duplicate question ids — and verify `quiz.gatesProgress` / `quiz.showFeedback` are booleans. Previously only `pageConfig` object literals were inspected. Dynamic-expression props are skipped to avoid false positives.

- **LMS data-contract bypass detection.** Build-time: errors on direct `tessera-quiz-complete` dispatch and `tessera-learn/runtime/*` imports, warns on quiz pages with no questions. Runtime: dev warning when a quiz mounts with zero questions registered through `useQuestion` — the custom-widget path static analysis can't see.

## 0.0.6

### Patch Changes

- **SCORM 1.2 + 2004 spec-conformance pass against SCORM Cloud.** Several response-encoding and lifecycle paths were re-used unchanged across both dialects; the strict Rustici validator rejects the mismatch with 405 / 406. This split-and-tighten release: SCORM 1.2 uses plain `,` / `.` / `:` delimiters per §3.4.7 (not the bracketed 2004 form), `t`/`f` for `true-false`, and slugs response/correct identifiers to `CMIIdentifier` (alphanumeric + underscore) — raw labels like `"88 Earth days"` become `88_Earth_days`. SCORM 2004 applies the same slug rule for `short_identifier_type` and emits zone-free, second-resolution `cmi.interactions.n.timestamp` (`2026-05-12T00:32:28` per §5.3.3). All CMIDecimal writes round through `formatReal107` so fractional scores don't exceed `real(10,7)`.

- **SCORM 2004 catch-up with cmi5.** Reads `cmi.mode` on init and suppresses every learner-record write in `browse` / `review` launches (exposed via `getLaunchMode()`). Reads `cmi.scaled_passing_score` and `cmi.completion_threshold` (exposed via `getMasteryScore()` / `getCompletionThreshold()`); `App.svelte` lets the LMS-supplied mastery override `scoring.passingScore`. Writes `cmi.location` from `SavedState.b` and `cmi.progress_measure = 1` on completion. SCORM 1.2 gets the equivalent `cmi.core.lesson_location` write.

- **Manifest `xsi:schemaLocation`.** Both 1.2 and 2004 `imsmanifest.xml` now declare the IMS CP and ADL CP XSD pairs. Strict importers flag the absence.

- **Error logging parity with cmi5.** Every queued LMS write now carries the cmi key as context; retry give-up surfaces it alongside the code (`GetLastError`), message (`GetErrorString`), and the verbose diagnostic (`GetDiagnostic`, which SCORM Cloud uses to name the offending element). `LMSInitialize` failure, malformed `cmi.suspend_data`, non-numeric `cmi.interactions._count` (silent fallback to 0 would clobber prior session records), and terminate-path `Commit` / `LMSFinish` failures all log instead of failing silently.

## 0.0.5

### Patch Changes

- **cmi5 spec conformance against strict LRSes.** End-to-end validated against SCORM Cloud. The adapter now consumes the documents cmi5 actually requires and emits the statement shapes strict validators accept, replacing several heuristics that produced silent rejections in earlier versions.
  - **`LMS.LaunchData` (§10)** — fetched at init; `contextTemplate` is now the base context on every Defined Statement (§9.6.2). The Publisher Activity (`contextActivities.grouping`, §9.6.2.3) and session id extension (§9.6.3.1) come from there, not from heuristic URL parsing. `launchMode`, `returnURL`, `launchParameters`, `masteryScore`, and `moveOn` are also read from LaunchData and exposed via new getters: `getLaunchMode()`, `getReturnURL()`, `getLaunchParameters()`. LaunchData wins over the URL `masteryScore` parameter.
  - **Learner Preferences (§11)** — `cmi5LearnerPreferences` Agent Profile is fetched at startup _before_ Initialized, satisfying the §11 obligation strict LRSes enforce. Exposed via `getLearnerPreferences()`.
  - **`launchMode` (§10.2.2)** — Browse and Review launches now suppress every Defined Statement except Initialized and Terminated.
  - **`exit()` method (§10.2.6)** — new explicit-exit path. Calls `terminate()`, awaits the publisher queue so Terminated lands first, then `window.location.assign`s to the LMS-supplied `returnURL`.

  Spec-conformance fixes to lifecycle statement shapes:
  - **§9.6 Context Categories** — every Defined Statement now carries the `cmi5` Category Activity in `contextActivities.category`; Completed / Passed / Failed additionally carry the `moveOn` Category. Without these, conformant LRSes silently fail to roll up cmi5 lifecycle state.
  - **§9.5.1 score scope** — `result.score` is dropped from Completed (forbidden) and kept on Passed / Failed only.
  - **§9.6.3.2 masteryScore extension** — scoped to Passed / Failed only; previously emitted on every Defined Statement.
  - **§9.3.4 / §9.3.5 score-vs-mastery invariant** — a Passed with `scaled < masteryScore` or a Failed with `scaled >= masteryScore` would be non-conformant; the verb is preserved and the score is dropped (with a console warning).
  - **§9.3.9 Satisfied** — no longer emitted by the AU. Satisfied is an LMS-only verb; sending it from the AU triggers "origin of statement does not match request context" rejections.
  - **§9.3 Suspended** — no longer emitted. Suspended isn't in the cmi5 verb enumeration. Incomplete exits are signalled by Terminated without a preceding Completed; the LMS handles Abandoned (§9.3.6) and resume itself.
  - **§9.6.2 contextTemplate merge** — template-supplied categories are concatenated with the AU's required ones (never overwritten, per §10.2.1).

  cmi5 fetch / token plumbing:
  - **§11.2 auth-token parsing** — accepts the spec-conformant JSON body (`{"auth-token": "..."}`) in addition to the legacy plain-text form. Without this the Authorization header carried the entire JSON string, producing 400 "Malformed authorization header" on every authenticated call.

  Manifest (`cmi5.xml`) fixes:
  - `<au>` emits `<url>` as a child element (was an attribute) so the manifest passes the cmi5 CourseStructure XSD.
  - `<au>` emits a `launchMethod="AnyWindow"` attribute (required by the XSD).
  - `masteryScore` is rounded to 4 decimal places (§10.2.4) to avoid `0.7000000000000001` float drift.

  Operational visibility:
  - LRS non-2xx responses now surface the response body in the outcome's error message (capped at 500 chars) — debugging cmi5 rejections no longer requires snapshotting the network panel.
  - Every lifecycle statement (Initialized / Completed / Passed / Failed / Terminated / Answered) now logs a console warning on LRS rejection with the verb name and status. The previous `.catch(() => {})` path swallowed 4xx/5xx outcomes that the publisher resolves successfully.
  - State API GET / PUT and Agent Profile GET log meaningful non-2xx statuses (404 is silent on resume + prefs, since "no document" is normal).

## 0.0.4

### Patch Changes

- **Manual completion** — new `completion.mode: "manual"` lets authors own the moment of completion, either by declaring `pageConfig.completesOn: "view"` on a page or by calling `useCompletion().markComplete()` from any component. First-to-fire wins; the latch is monotonic and persists across resume. Optional `completion.trigger: "page"` opts into a build-time satisfiability check; `requireSuccessStatus: "passed" | "failed"` ties success status to the manual mark for compliance "acknowledge" flows. Behavior is identical across SCORM 1.2 / 2004 4th / cmi5 / web — no adapter changes.

  **SCORM suspend overflow / cmi5 mastery + moveOn** — SCORM adapters now warn when serialized `cmi.suspend_data` exceeds the spec cap (1.2: 4096; 2004: 64000) instead of silently truncating on the LMS side. cmi5 honors LMS-supplied `masteryScore` from the launch contract (overrides `scoring.passingScore` for the session) and respects the `moveOn` criterion when emitting Completed/Passed/Failed.

## 0.0.3

### Patch Changes

- Ship the MIT `LICENSE` file inside the package tarball. Previous versions declared `"license": "MIT"` in `package.json` but did not include the license text, which is required by the MIT terms and expected by license-auditing tools.

## 0.0.2

### Patch Changes

- **Custom widgets** — `useQuestion` gains a standalone-mode retry surface so authors of custom question widgets can build their own Try-Again UI on top of the hook (matching what the built-in widgets already do): `maxRetries` option, `retry()` method, and `canRetry`/`retryCount` getters on the returned handle. No-ops inside a `<Quiz>` (the parent quiz still drives retries there).

  **Sorting / Matching reactivity (Svelte 5)** — fix two bugs that survived the Svelte 4 → 5 migration:
  - Sorting placements were stored in a plain `Map` under `$state`; `.set` / `.delete` didn't trigger reactivity, so the UI only updated when adjacent reassignments happened to invalidate. Switched to `SvelteMap`.
  - Matching's auto-submit-on-final-pair was driven from a `$effect` reading derived state — moved into the match handler so it fires once when the final pair lands.

  **Sorting accessibility**
  - Drop targets are now keyboard-activatable: tab reaches each target, Enter/Space places the selected card. Previously keyboard users could select the deck card but had no way to drop it.
  - The deck card actually shows a focus ring now — the previous rule used `outline:` with a `box-shadow`-shaped value (`0 0 0 3px rgba(...)`), which is invalid syntax and was silently ignored.

  **Quiz feedback / retry policy** — `course.config.js`'s `quiz.feedbackMode` and `quiz.retryMode` accept author predicates in addition to the `'immediate'` / `'review'` / `'full'` / `'incorrect-only'` enum values: `feedbackMode: (state) => boolean` controls visibility per question on demand, and `retryMode: (results) => Set<number>` lets authors decide which questions stay locked on retry.

  **Internal refactors** (no API change for course authors): SCORM 1.2 / 2004 adapters share a base class; xAPI retry helpers are deduplicated; plugin pageConfig parsing and validation are unified; quiz components delegate state to the `useQuiz` hook so a custom `quiz.svelte` shell is more reliable.
