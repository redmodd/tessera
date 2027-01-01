# AGENTS.md: Tessera Course Authoring Guide

> **Scope:** authoring courses in a Tessera workspace. In the framework monorepo (where this file is `packages/tessera-learn/AGENTS.md`) these rules do not govern framework source: follow the repo-root `AGENTS.md`, and update this guide when a change alters what it documents.

Tessera is an LMS-tracking runtime for interactive learning content (SCORM 1.2 / SCORM 2004 4e / cmi5 / xAPI 1.0.3 / static web). It owns tracking, progress, completion/success rollup, persistence, and navigation gating. You own the presentation layer.

This is the canonical reference for authoring a Tessera course. Read it before generating or editing course code. You are reading `node_modules/tessera-learn/AGENTS.md`; it updates when you bump `tessera-learn`.

## Hard rules

- **Svelte 5 syntax only.** Runes (`$state`, `$derived`, `$props`, `$effect`), `onclick={...}`, snippets with `{@render ...}`. No `export let`, `on:click`, `<slot>` or `<script context="module">`.
- **Public API only.** Import from `tessera-learn`, never from `tessera-learn/runtime/*`.
- **`pageConfig` and `course.config.js` are static object literals.** Trailing commas, unquoted keys and single quotes are fine (JSON5); variables, shorthand properties, function calls, template literals and computed values are not.
- **No runtime data fetching in pages.** No `fetch()` or dynamic loaders in page components.
- **Third-party libraries** go in the workspace `package.json`.
- **Never edit `node_modules/`.** The next install wipes it. Use an [extension point](#editing-rules).

## Workflow

1. Edit files under `courses/<name>/`.
2. Run `pnpm validate <course>`. Fix every error, and treat a warning as a defect unless you intend it.
3. Before handing off or exporting, run `pnpm check <course>` (validate, then the axe audit).

`pnpm dev <course>` never exits: run it in the background, or leave it to the user.

## Reference files

This file holds what every task needs. The topics below live in `docs/` beside it. **Read the matching file before starting such a task.** Link paths in this guide are relative to this file: open `docs/scoring.md` as `node_modules/tessera-learn/docs/scoring.md`.

| Task                                                                                   | Read                                                                                                                                                  |
| -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Graded pages, course score weighting, optional pages, pass/fail, manual completion     | [`node_modules/tessera-learn/docs/scoring.md`](docs/scoring.md)                                                                                       |
| Custom question widget, quiz shell, layout, navigation or progress UI                  | [`node_modules/tessera-learn/docs/hooks.md`](docs/hooks.md), then [`node_modules/tessera-learn/docs/recipes.md`](docs/recipes.md) for worked examples |
| Custom xAPI statements, a second LRS                                                   | [`node_modules/tessera-learn/docs/xapi.md`](docs/xapi.md)                                                                                             |
| Export packages, supported browsers, the web CSP, per-LMS behaviour, testing in an LMS | [`node_modules/tessera-learn/docs/export.md`](docs/export.md)                                                                                         |
| Updating `tessera-learn` to a newer version                                            | [`node_modules/tessera-learn/docs/updating.md`](docs/updating.md)                                                                                     |

---

## Workspaces

A Tessera project is a **workspace**: one `package.json` and one `node_modules` shared by many courses, plus a `shared/` design system. Each course is a self-contained folder under `courses/`.

```
my-courses/
├── package.json            # the one package: owns tessera-learn, svelte, scripts
├── shared/                 # design system shared across courses (imported as $shared)
│   ├── Button.svelte
│   └── tokens.css
├── courses/
│   ├── starter-course/     # a course = course.config.js, pages/, …
│   └── <next course>/
└── AGENTS.md               # pointer to this guide (workspace root only)
```

Rules:

- **Open the workspace folder**, not an individual course, so the root `AGENTS.md` stays in scope.
- Everything below "Project Structure" describes a single course: the contents of one `courses/<name>/`.
- Name the course on every command. A bare command at the workspace root errors and lists courses; it never picks one.

### `$shared`

`$shared` resolves to the workspace `shared/` directory and is bundled into each course's export. Import from it in any course: `import Button from '$shared/Button.svelte'`, `import '$shared/tokens.css'`.

---

## Commands

From the workspace root:

```bash
pnpm install                            # first time only
pnpm tessera new <name>                 # scaffold courses/<name>/
pnpm tessera duplicate <source> <new>   # copy a course to courses/<new>/ with a fresh id
pnpm dev <course>                       # dev server at http://localhost:5173
pnpm validate <course>                  # static checks only: no server, no bundle
pnpm a11y <course>                      # runtime a11y audit on its own
pnpm check <course>                     # validate, then the a11y audit
pnpm export <course>                    # build + package for export.standard
pnpm export <course> --standard <web|scorm12|scorm2004|cmi5|xapi>   # override it for one build (validate takes it too)
cd courses/<name> && npx tessera dev    # inside a course: npx, not pnpm, and omit the name
```

- Course names: lowercase letters, digits, `-`, `_` and `.`, starting with a letter or digit.
- `new` / `dev` / `export` / `validate` / `a11y` / `check` are **reserved script names** aliasing the `tessera` subcommands. Don't repurpose them. `duplicate` has no script: run it as `pnpm tessera duplicate`.
- `dev` hot-reloads pages, layouts, components and `course.config.js`. It stores progress in `localStorage` whatever `export.standard` is, so clear site data to restart as a new learner.
- After `duplicate`, update the copy's `title` and any `xapi` `activityId` in `course.config.js` (and the heading in its `layout.svelte`, if it kept the scaffolded one).

### What `new` scaffolds

| File                         | Contents                                                                                                             |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `course.config.js`           | `title`, a generated `id`, `language`, free navigation, percentage completion at 100, `passingScore: 70`, web export |
| `layout.svelte`              | Custom chrome: header, Previous/Next. No sidebar and no Exit button                                                  |
| `pages/01-getting-started/…` | One section, one lesson, one page, each folder with a `_meta.js`                                                     |
| `styles/custom.css`          | `--tessera-primary` on `:root`, for overrides                                                                        |

Delete `layout.svelte` to get the default chrome (sidebar, plus an Exit button under an LMS). See [Custom Layouts](docs/recipes.md#custom-layouts).

### Updating the framework

Follow [`node_modules/tessera-learn/docs/updating.md`](docs/updating.md) instead of running `pnpm add tessera-learn@latest` on its own: an update can need workspace and course edits, and can reset learners' saved progress.

### Customising the build (optional)

You never write `vite.config.js`. To extend the build, add `tessera.config.js` to the course folder, beside `course.config.js`. It is a **partial** Vite config (an object, or Vite's function form) merged on top of Tessera's, and applies to that course only; one at the workspace root is ignored. Never scaffolded, never touched by updates.

```js
// courses/<name>/tessera.config.js
export default {
  server: { port: 4000 },
};
```

---

## Project Structure

### Required

```
my-course/
├── course.config.js          # Course configuration, with a title
└── pages/                     # at least one section dir with .svelte files
    └── intro/
        ├── _meta.js           # Section title
        └── welcome.svelte     # pageConfig with a title
```

`pages/` must contain one or more **section directories**, each with a `_meta.js` and one or more `.svelte` files (directly or in lesson subdirectories, which need a `_meta.js` too).

### Optional

```
my-course/
├── layout.svelte              # Custom chrome (replaces the default sidebar and page nav); scaffolded
├── quiz.svelte                # Custom quiz shell (replaces built-in <Quiz>)
├── course.runtime.js          # Runtime hooks: canAccess, xAPI auth/actor resolvers
├── components/                # Course-local components, imported by relative path
├── assets/                    # Images, audio, video (referenced via $assets/)
├── styles/                    # Custom CSS overrides
└── pages/
    └── 01-intro/              # Numeric prefix → controls order
        ├── _meta.js           # Section title (required); page order
        ├── welcome.svelte     # Page directly in the section ("flat" shape)
        └── 01-getting-started/  # Lesson subdirectory ("nested" shape)
            ├── _meta.js       # Lesson title (required); page order
            └── overview.svelte
```

### Editing rules

- **Edit freely:** `pages/`, `course.config.js`, `course.runtime.js`, `layout.svelte`, `quiz.svelte`, `components/`, `assets/`, `styles/`.
- **Components:** course-local ones go in `components/` and are imported by relative path (`import MyChoice from '../../components/MyChoice.svelte'`). Ones shared across courses go in the workspace `shared/` (`$shared/…`).
- To change framework behaviour, use an extension point:

| Need                                           | Use                                          |
| ---------------------------------------------- | -------------------------------------------- |
| New question type / interactive widget         | custom component with the `useQuestion` hook |
| Different course chrome (header, nav)          | `layout.svelte`                              |
| Different quiz UI                              | `quiz.svelte` with the `useQuiz` hook        |
| Styling                                        | `styles/`                                    |
| Navigation, completion, scoring, export target | `course.config.js`                           |
| Custom page access, runtime LRS auth/actor     | `course.runtime.js`                          |

If none fit, surface the limitation instead of patching around it.

### Hierarchy and ordering

- Manifest is always **section → lesson → page**. Files directly in a section folder form one implicit untitled lesson, ordered before the section's lesson subdirectories. Both shapes can coexist.
- A section or lesson folder with no `.svelte` pages is left out of the course with a warning, and needs no `_meta.js`.
- Sorting is alphabetical by directory/filename. Numeric prefixes on directories (`01-`, `02-`) set explicit order and are stripped from slugs (`01-getting-started/` → slug `getting-started`).
- Page filenames keep their prefix (`01-welcome.svelte` → slug `01-welcome`), so control page order **within a lesson** with `_meta.js`, not filename prefixes.

### `_meta.js`

**Required** in every section and lesson folder with pages (build error without it).

- `title`: **required**, a non-empty string.
- `pages`: optional page order; without it pages sort alphabetically. Listed names come first; unlisted `.svelte` files are appended alphabetically with a warning. A listed name with no file is a build error.
- A section's `_meta.js` also orders the pages placed directly in that section.

```js
export default { title: 'How to play', pages: ['welcome', 'objectives'] };
```

---

## Authoring Surfaces

1. **Built-in components**: `Callout`, `Image`, `MultipleChoice`, `FillInTheBlank`, `Matching`, `Sorting`, etc. from `tessera-learn`. Import only what you use. Custom `useQuestion` widgets render feedback with `QuestionReview` ([Recipe 2b](docs/recipes.md#recipe-2b-custom-question-widget-for-a-custom-quiz-shell)).
2. **Hooks**: `useQuestion`, `useQuiz`, `useNavigation`, `useProgress`, `useCompletion`, `usePersistence`, `useCourse`. The stable contract between custom widgets and the runtime. See [`node_modules/tessera-learn/docs/hooks.md`](docs/hooks.md).
3. **Custom layout**: `layout.svelte` at the course root replaces the default chrome. See [Custom Layouts](docs/recipes.md#custom-layouts).
4. **Custom quiz shell**: `quiz.svelte` at the course root replaces the quiz UI for every page with `pageConfig.quiz`. See [`useQuiz`](docs/hooks.md#usequiz) and [Recipe 2](docs/recipes.md#recipe-2-custom-quiz-shell-via-quizsvelte).
5. **Custom xAPI**: `useXAPI()` emits your own verbs. See [Custom xAPI](docs/xapi.md#custom-xapi-statements).
6. **Runtime hooks**: `course.runtime.js` at the course root exports `canAccess` and xAPI `auth`/`actor` resolvers. See [Runtime hooks](#runtime-hooks-courseruntimejs).

A custom widget that calls `useQuestion` and emits an `Interaction` is scored, reported, and persisted identically to `<MultipleChoice>`. Pass `text` (the question as shown) so LMS reports show it, and each option's text (`{ id, text }` in `options`, or `optionPairs` for matching) so LMS and LRS reports show it (SCORM 2004 for choice, sequencing and matching only; not SCORM 1.2).

---

## Creating Pages

Each page is a `.svelte` file inside a lesson folder; standard HTML works as-is. Import components from `tessera-learn` (`import { Callout, Image } from 'tessera-learn'`).

Every page needs a `pageConfig` with a `title`. It must be a **static object literal** exported from a `<script module>` block.

```svelte
<script module>
  export const pageConfig = { title: 'Introduction to the Topic' };
</script>

<h1>Introduction to the Topic</h1>
```

| Field         | Type      | Default         | Purpose                                                                                           |
| ------------- | --------- | --------------- | ------------------------------------------------------------------------------------------------- |
| `title`       | `string`  | none (required) | Page title in the navigation and the browser tab                                                  |
| `quiz`        | `object`  | none            | Makes the page a quiz page. See [`pageConfig.quiz` fields](#pageconfigquiz-fields)                |
| `graded`      | `boolean` | `false`         | Page counts toward the course score. See [Per-page weighting](docs/scoring.md#per-page-weighting) |
| `required`    | `boolean` | `true`          | Graded pages only. See [Per-page weighting](docs/scoring.md#per-page-weighting)                   |
| `weight`      | `number`  | `1`             | Graded pages only. See [Per-page weighting](docs/scoring.md#per-page-weighting)                   |
| `completesOn` | `"view"`  | none            | `completion.mode: "manual"` only. See [Manual completion](docs/scoring.md#manual-completion)      |

An unknown field warns and is ignored. Don't skip heading levels in page markup (`<h2>` then `<h4>` warns).

---

## Component Reference

All components import from `tessera-learn`. Nothing loads automatically. Each is accessible by construction (ARIA roles, keyboard, focus management); you only supply the props below.

### Callout

Styled box; children become the body. Prop `type`: `"info"` (default) | `"warning"` | `"tip"` | `"important"`.

```svelte
<Callout type="warning"><p>Be careful.</p></Callout>
```

### Image

Lazy-loaded, renders as `<figure>`/`<figcaption>`.

| Prop         | Type      | Description                                           |
| ------------ | --------- | ----------------------------------------------------- |
| `src`        | `string`  | Image URL. `$assets/` prefix supported                |
| `alt`        | `string`  | **Required unless `decorative`.** Alt text            |
| `decorative` | `boolean` | Ornamental image: empty `alt`. Use _instead of_ `alt` |
| `caption`    | `string`  | Optional caption                                      |

Rules:

- Every `<Image>` needs exactly one of: meaningful `alt`, or `decorative={true}`. The validator errors if neither is present.
- `decorative` is a boolean: write `decorative` or `decorative={true}`, never `decorative="true"` (a string is rejected).

```svelte
<Image
  src="$assets/diagram.png"
  alt="System architecture diagram"
  caption="Figure 1"
/>
<Image src="$assets/flourish.svg" decorative={true} />
```

### Accordion / AccordionItem

Expandable panels, one open at a time. `AccordionItem` takes a `title` prop; children are the body.

```svelte
<Accordion>
  <AccordionItem title="What is Tessera?">
    <p>An LMS tracking runtime for interactive learning content.</p>
  </AccordionItem>
  <AccordionItem title="How do I start?">
    <p>Add pages in <code>pages/</code> and import components.</p>
  </AccordionItem>
</Accordion>
```

### Carousel / CarouselSlide

Slide viewer; wrap each slide's content in `<CarouselSlide>`.

```svelte
<Carousel>
  <CarouselSlide>
    <h3>Step 1</h3>
    <p>Plan.</p>
  </CarouselSlide>
  <CarouselSlide>
    <h3>Step 2</h3>
    <p>Build.</p>
  </CarouselSlide>
</Carousel>
```

### RevealModal

Modal opened by a button. Uses Svelte 5 snippets.

| Prop      | Type      | Description                                                         |
| --------- | --------- | ------------------------------------------------------------------- |
| `title`   | `string`  | Modal heading; names the dialog                                     |
| `trigger` | `snippet` | Content of the button that opens the modal: text, an image, an icon |
| `content` | `snippet` | Modal body                                                          |

- The trigger snippet is the button's _content_. Never put a `<button>`, link or input in it: that nests one control inside another.
- Restyle the button with CSS on `.tessera-reveal-trigger`.

```svelte
<RevealModal title="Details">
  {#snippet trigger()}More info{/snippet}
  {#snippet content()}
    <h3>Additional Information</h3>
    <p>Press Escape or click outside to close.</p>
  {/snippet}
</RevealModal>
```

### Video / Audio

`Video` is a lazy-loaded YouTube/Vimeo iframe (auto-detected, responsive 16:9) or native `<video>` for direct files; `Audio` is a native player. Both share these props:

| Prop         | Type     | Description                                                                                                                                |
| ------------ | -------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `src`        | `string` | URL or `$assets/` path                                                                                                                     |
| `title`      | `string` | **Required.** Accessible label (empty/whitespace rejected)                                                                                 |
| `tracks`     | `array`  | Caption tracks → `<track>`; `{ src, kind?: 'captions' \| 'subtitles', srclang?, label? }`. Native players only (ignored for YouTube/Vimeo) |
| `transcript` | `string` | Transcript in a `<details>`. Load from file via `?raw` import                                                                              |

`Video` also takes `poster` (URL or `$assets/` path), native video only; match the video's ratio, since the poster sizes the box until play.

Captions rule (WCAG 1.2): native video needs `tracks` or `transcript`, an embed needs `transcript` (embeds can't carry `<track>`); the validator warns when `<Audio>` has no `transcript`.

```svelte
<script>
  import intro from '$assets/intro.txt?raw';
</script>

<Video src="https://youtube.com/watch?v=ID" title="Intro" transcript={intro} />
<Video
  src="$assets/demo.mp4"
  title="Demo"
  tracks={[
    {
      src: '$assets/demo.en.vtt',
      kind: 'captions',
      srclang: 'en',
      label: 'English',
    },
  ]}
/>
<Audio src="$assets/lecture.mp3" title="Lecture 1" transcript={intro} />
```

---

## Quizzes

A quiz page is a normal page with `pageConfig.quiz` set. The runtime wraps it in the resolved quiz shell (built-in `<Quiz>`, or a project `quiz.svelte` if present). Drop question components at the page root, with no `<Quiz>` wrapper.

The built-in `<Quiz>` shows one question at a time (Back / Next / Submit), then a results screen with **Retry Quiz** (while attempts remain) and **Review Answers** (hidden under `feedbackMode: "never"` and on a result restored without its answers).

### Setup

```svelte
<script module>
  export const pageConfig = {
    title: 'Module 1 Quiz',
    quiz: { graded: true, maxAttempts: 3 },
  };
</script>

<script>
  import { MultipleChoice, FillInTheBlank } from 'tessera-learn';
</script>

<MultipleChoice
  id="planet"
  question="Which planet is closest to the Sun?"
  options={['Venus', 'Mercury', 'Earth', 'Mars']}
  correct={1}
/>

<FillInTheBlank
  id="symbol"
  question="What element has the symbol 'O'?"
  answers="Oxygen"
/>
```

### Rules

- **Pass every required prop**, listed under [Question types](#question-types). A missing one is a build error.
- **Question `id`s are unique within a page, and use only ASCII letters, digits and underscores** (`planet`, `q1`, `final_2`). SCORM 1.2 rewrites anything else (`q-planet` → `q_planet`, `café` → `cafe`) and SCORM 2004 replaces whitespace and emoji (`my question` → `my_question`) and a `urn:` that does not open a URN (`urn:q1` → `urn_q1`). The build warns on a rewrite and errors on a duplicate only for an `id` written as a literal (`id="q1"` or `id={'q1'}`); a quiz renames a duplicate it meets at runtime (`q1-2`), which changes its `cmi.interactions` key.
- **Keep a question's `id` when you edit its prompt.** The id keys the learner's saved answer and the question's LMS record.
- **Page markup outside the question components renders as an intro.** The built-in `<Quiz>` shows it above the current question and hides it on the results and review screens. Under `<Quiz>` prose cannot be interleaved between questions; a custom shell can (see [Recipe 2c](docs/recipes.md#recipe-2c-inline-layout-prose-between-questions)).
- **Custom widgets register through `useQuestion`; only `useQuiz().submit()` scores the quiz.** Anything else and the LMS sees nothing.

### `pageConfig.quiz` fields

| Field           | Type                                 | Default    | Description                                                                                                                                                                                                                                                                                     |
| --------------- | ------------------------------------ | ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `graded`        | `boolean`                            | `false`    | Whether the score counts toward course success                                                                                                                                                                                                                                                  |
| `gatesProgress` | `boolean`                            | `false`    | Passing required to access the next page (works in `free` and `sequential`)                                                                                                                                                                                                                     |
| `maxAttempts`   | `number`                             | `Infinity` | Submissions allowed before Retry stops being offered. Counted in suspend data, so it holds across sessions until the LMS attempt ends ([export](docs/export.md#lms-behaviour)); the recorded score is the best attempt                                                                          |
| `feedbackMode`  | `"review" \| "immediate" \| "never"` | `"review"` | `immediate`: each question's Submit locks, reports and shows feedback for that answer, then the button reads "Next Question" ("See Results" on the last). `review`: post-submit only. `never`: off                                                                                              |
| `retryMode`     | `"full" \| "incorrect-only"`         | `"full"`   | `full` resets every answer on retry; `incorrect-only` resets only wrong answers: correct ones stay locked, and answers to questions with no `correct` stay editable. On a return visit, a question whose answer did not come back (see [`restored`](docs/hooks.md#usequiz)) is reset either way |
| `draw`          | `number \| { [pool]: number }`       | all        | Questions per attempt, drawn at random: a count from every question, or a count from each named `pool` plus every question with no `pool`. See [Question banks](#question-banks)                                                                                                                |
| `shuffle`       | `boolean`                            | `false`    | Show the attempt's questions in random order                                                                                                                                                                                                                                                    |

### Question banks

Write every question on the page with a literal `id`; the quiz picks which of them make up each attempt.

```svelte
<script module>
  export const pageConfig = {
    title: 'Safety check',
    quiz: { graded: true, draw: { basics: 3, advanced: 2 }, shuffle: true },
  };
</script>

<MultipleChoice id="safety_intro" ... />
<!-- no pool: in every attempt -->
<MultipleChoice id="b_units" pool="basics" ... />
<MultipleChoice id="a_torque" pool="advanced" ... />
```

- **Retry:** `retryMode: "full"` draws a new set and order; `"incorrect-only"` keeps the attempt's questions and order.
- **The draw is saved.** Leaving or reloading before Submit asks the same questions again; a return visit after Submit gets them back for review. A result whose answers were not saved (see [`restored`](docs/hooks.md#usequiz)) comes back with no questions, and Retry draws a new set in both modes.
- **`draw: 5` draws from every question**, and `pool` is then an error. A quiz that needs always-included questions uses named pools.
- **Every `pool` must be named in `draw`, and each count must be no larger than its pool.** The build checks questions written on the page; a dev warning covers questions it can't see.
- **Render every question before the learner answers one.** The quiz draws again when questions mount late (a shell's Start button), but one that mounts after an answer (inside `{#await}`, an `{#if}` the learner toggles, a lazy import) is left out of the attempt.
- **Share a pool across pages** by putting its questions in a component both pages import. See [Recipe 5](docs/recipes.md#recipe-5-question-bank-shared-across-pages).

### Per-question weighting

Pass `weight` (default 1; non-positive or non-finite counts as 1) to change how much a question pulls on the page score, inside `<Quiz>` and standalone alike. Page score = `Σ(weight × score) / Σ(weight)`, rounded to 2 decimal places. In a quiz each `score` is 0 or 100; standalone it is what `score()` returns, clamped to 0–100. A question with no `correct` (and, standalone, no `score()`) is left out, and a quiz or page of only those scores 100, so leave `graded` off on such a quiz or page. Weights change the page score only: each question is still reported to the LMS as one interaction, pass/fail or, with no `correct`, no result.

Per-page weighting, optional pages, pass/fail and manual completion are in [`node_modules/tessera-learn/docs/scoring.md`](docs/scoring.md).

### Question types

Props listed before "Optional" are required. Every type also requires `id` and accepts `weight` (default 1), `pool` (`string`, see [Question banks](#question-banks)) and `correctFeedback` / `incorrectFeedback` (`string`). Syntax is shown in [Setup](#setup); the complex shapes get an example below.

**MultipleChoice**: `question` `string`, `options` `string[]`, `correct` `number` (the 0-based index into `options`, not the answer text: `correct={1}` is the second option). Optional: `optionFeedback` `string[]`, shown next to each option after submitting; the chosen option's entry replaces `correctFeedback` / `incorrectFeedback`.

**FillInTheBlank**: `question` `string`, `answers` `string | string[]` (distinct spellings only). Optional: `caseSensitive` `boolean` (default `false`, so don't list case variants).

**Matching**: `question` `string`, `pairs` `{left, right}[]`. Right column auto-shuffled; click left then right to match (tap on mobile), click a pair to unmatch; all pairs must be correct.

```svelte
<Matching
  id="capitals"
  question="Match country to capital:"
  pairs={[
    { left: 'France', right: 'Paris' },
    { left: 'Germany', right: 'Berlin' },
  ]}
/>
```

**Sorting**: `question` `string`, `items` `string[]`, `targets` `string[]` (category labels), `correct` `number[]` (parallel to `items`: same length, each entry a 0-based index into `targets`). Drag-and-drop or click-to-place.

```svelte
<Sorting
  id="animals"
  question="Sort each animal:"
  items={['Dog', 'Eagle', 'Salmon', 'Cat']}
  targets={['Mammals', 'Birds', 'Fish']}
  correct={[0, 1, 2, 0]}
/>
```

### Standalone questions

All four types work outside `<Quiz>` for inline practice. Each shows a Submit button, disabled until the answer is complete. All offer Try again after an answer that scores under 100, until `maxRetries` is spent. They accept `maxRetries` (`number`, default `Infinity`), `weight` (`number`, default `1`) and `graded` (`boolean`, default `false`). The answer, the retry count and the full-score lock are saved with the page's progress: a learner who returns sees the question submitted with their answer, an answer that scored 100 stays locked, and `maxRetries` counts across visits until the LMS attempt ends. Practice by default; `graded` makes the answer count toward the page score, which a `graded: true` page needs:

```svelte
<MultipleChoice graded id="..." question="..." options={[...]} correct={0} />
```

Inside `<Quiz>` the quiz owns grading, so `graded` is ignored there. For a custom widget, build it with `useQuestion` (see [Recipe 3](docs/recipes.md#recipe-3-graded-standalone-question)).

---

## Assets

Drop files into `assets/`. Reference with `$assets/` in built-in component props (`<Image src="$assets/photo.png" alt="…" />`); in CSS use a relative path (`url('../assets/bg.png')`). External URLs work too. At build the plugin copies `assets/` → `dist/assets/`, so paths resolve the same in dev and the bundle.

### `$assets/` in custom components

`$assets/` is **only** rewritten in ES `import` statements (Vite alias), the `src` and `tracks[].src` props of built-in `Image`/`Audio`/`Video`, and `branding.logo`. **Raw HTML attributes are NOT rewritten**: `<img src="$assets/foo.svg">`, `new Audio('$assets/...')`, and JS-built CSS `url()` strings all 404 silently. Pick by use case:

**One-off: ES import (preferred).** Build-time bundling, hashing, fails the build if missing:

```svelte
<script>
  import url from '$assets/diagram.svg?url';
</script>

<img src={url} alt="Diagram" />
```

**Collection chosen at runtime: `import.meta.glob`.** Same build-time guarantees:

```js
const signs = import.meta.glob('$assets/signs/*.svg', {
  eager: true,
  query: '?url',
  import: 'default',
});
const url = signs[`/assets/signs/${filename}`]; // look up by full key
```

**A `src` prop that accepts `$assets/` like the built-ins: `resolveAsset(src)`.** Rewrites a leading `$assets/` to `./assets/` and passes other URLs through. No build-time guarantees.

```svelte
<script>
  import { resolveAsset } from 'tessera-learn';
  let { src, alt } = $props();
</script>

<img src={resolveAsset(src)} {alt} />
```

**Pure runtime string (last resort).** No build-time guarantees; only when the filename comes from server data: `` const src = `./assets/signs/${filename}` ``.

---

## Styling

Add `.css` files to `styles/`. Framework CSS sits in the `tessera` cascade layer, so any unlayered rule in `styles/` or a component `<style>` overrides it, whatever the specificity. That includes element selectors: `button { … }`, `input { … }` or `p { … }` in `styles/` also restyles the buttons, text fields, `MultipleChoice` radios and paragraphs inside built-in components, and a `display` or `position` rule can reveal their hidden or screen-reader-only text, so target your own classes. CSS in any author `@layer` outranks framework CSS too: Tailwind's preflight strips the margins, padding, borders and button backgrounds of every built-in component, so leave preflight out. Theme globally by overriding these custom properties:

| Property                                       | Default                               |
| ---------------------------------------------- | ------------------------------------- |
| `--tessera-primary`                            | `#2563eb`                             |
| `--tessera-primary-on-bg`                      | unset, see below                      |
| `--tessera-primary-on-bg-strong`               | the `-on-bg` at 70% over the text     |
| `--tessera-on-primary`                         | `#ffffff`                             |
| `--tessera-primary-bg`                         | the primary at 15% over transparent   |
| `--tessera-primary-hover`                      | the primary at 70% over black         |
| `--tessera-text`                               | `#1f2937`                             |
| `--tessera-text-light`                         | `#6b7280`                             |
| `--tessera-bg`                                 | `#ffffff`                             |
| `--tessera-bg-secondary`                       | `#f9fafb`                             |
| `--tessera-border`                             | `#e5e7eb`                             |
| `--tessera-success`                            | `#147638`                             |
| `--tessera-error`                              | `#b91c1c`                             |
| `--tessera-success-bg` / `--tessera-error-bg`  | the color at 8% over transparent      |
| `--tessera-success-border` / `-error-border`   | the color at 25% over transparent     |
| `--tessera-warning`                            | `#b45309`                             |
| `--tessera-font-family`                        | `'Inter', system-ui, sans-serif`      |
| `--tessera-font-size-base`                     | `1rem`                                |
| `--tessera-line-height`                        | `1.6`                                 |
| `--tessera-spacing-xs`                         | `0.25rem`                             |
| `--tessera-spacing-sm` / `-md` / `-lg` / `-xl` | `0.5rem` / `1rem` / `1.5rem` / `2rem` |
| `--tessera-sidebar-width`                      | `280px`                               |
| `--tessera-content-max-width`                  | `800px`                               |
| `--tessera-focus-outline`                      | `2px solid var(--tessera-text)`       |
| `--tessera-focus-halo`                         | `0 0 0 4px var(--tessera-bg)`         |
| `--tessera-shadow-sm`                          | `0 2px 8px rgba(0, 0, 0, 0.08)`       |
| `--tessera-shadow-lg`                          | `0 20px 60px rgba(0, 0, 0, 0.2)`      |
| `--tessera-transition-fast` / `-normal`        | `150ms ease` / `250ms ease`           |

Every `:focus-visible` element gets `outline: var(--tessera-focus-outline)`, `outline-offset: 2px` and `box-shadow: var(--tessera-focus-halo)`, except a heading with `tabindex="-1"`, which shows no ring. A `tabindex="-1"` wrapper the page change focuses (see [Custom Layouts](docs/recipes.md#custom-layouts)) does show it. Any rule of yours that sets `outline` or `box-shadow` on a focusable element beats this ring, including an element selector like `button { box-shadow: … }` in `styles/`. Restate the ring in a matching `:focus-visible` rule, and on `.wrapper:has(:focus-visible)` when a wrapper shows a child's focus.

Feedback text and the quiz score label render in `--tessera-success` / `--tessera-error` on `--tessera-success-bg` / `--tessera-error-bg`, an 8% tint of the same color, laid over `--tessera-bg` or `--tessera-bg-secondary`. An override must keep 4.5:1 contrast against that tint over both backgrounds.

```css
:root {
  --tessera-primary: #0066cc;
  --tessera-content-max-width: 960px;
}
```

The `--tessera-primary-bg`, `-hover` and `-on-bg-strong` shades and the success and error tints mix from the `:root` values of the color tokens, so set color tokens on `:root` for them to follow. The properties with a hex default above take a color only: any other value, a gradient included, falls back to that default.

**Light primary colors.** Filled buttons put `--tessera-on-primary` text on the primary, and darken to `--tessera-primary-hover` on hover. Links, outlined buttons, hints, info callouts and selection indicators (selected borders, the radio dot, the progress bar) use `--tessera-primary-on-bg` on `--tessera-bg` and `--tessera-bg-secondary`. It's unset so it follows a `--tessera-primary` set on any element: in your own CSS, write `var(--tessera-primary-on-bg, var(--tessera-primary))`. Both defaults need a dark primary, so for a light one (yellow, orange, pale teal) set both to colors with 4.5:1 contrast, `-on-bg` against both backgrounds. Darkening can push the hover fill under 4.5:1 with dark `--tessera-on-primary` text (orange does), so set `--tessera-primary-hover` to a fill that holds it. Run `tessera a11y` to check text as rendered. It doesn't check hover states, so check the button hover fill yourself.

```css
:root {
  --tessera-primary: #facc15;
  --tessera-on-primary: #1f2937;
  --tessera-primary-on-bg: #854d0e;
}
```

**Dark themes.** Set `color-scheme: dark` with the color tokens, or scrollbars and your own `<input>`, `<select>` and `<textarea>` stay light and show `--tessera-text` on a white field. Lighten `--tessera-primary-on-bg`, `--tessera-success`, `--tessera-error` and `--tessera-warning` to keep 4.5:1 on the dark background.

```css
:root {
  color-scheme: dark;
  --tessera-bg: #111827;
  --tessera-bg-secondary: #1f2937;
  --tessera-text: #f3f4f6;
  --tessera-text-light: #9ca3af;
  --tessera-border: #374151;
  --tessera-primary-on-bg: #93c5fd;
  --tessera-success: #4ade80;
  --tessera-error: #f87171;
  --tessera-warning: #fbbf24;
}
```

---

## `course.config.js`

```js
export default {
  title: 'My Course', // required
  id: 'urn:uuid:…', // unique course identity; scaffolders generate one, keep it
  description: '',
  author: '',
  version: '1.0.0', // starts with a digit; only ASCII letters, digits, . - + _
  language: 'en', // required BCP-47 tag for <html lang> and LMS/LRS text
  resume: 'auto', // "auto" (default) restores progress unless page structure changed | "never"

  branding: {
    logo: '', // e.g. "$assets/logo.png"
  },

  chrome: 'default', // "default" | "custom" (pages render with no chrome); layout.svelte outranks it

  navigation: {
    mode: 'free', // "free" or "sequential"
  },

  completion: {
    mode: 'percentage', // "percentage" | "quiz" | "manual"
    percentageThreshold: 100, // 0–100 (percentage mode)
    // (manual only) trigger: "page", requireSuccessStatus: "passed" | "failed"
  },

  // optional; omitted, completion.mode implies it
  success: {
    from: 'quiz', // "quiz" | "fixed" | "none"
    // status: "passed" | "failed"   (from: "fixed" only)
  },

  scoring: {
    passingScore: 70, // optional under "manual" (defaults to 0, or 70 when a quiz judges)
  },

  export: {
    standard: 'web', // "web" | "scorm12" | "scorm2004" | "cmi5" | "xapi"
  },

  a11y: {
    level: 'warn', // "warn" (default) | "error"
    standard: 'wcag2aa', // "wcag2a" | "wcag2aa" (default) | "wcag21aa"
    ignore: [], // rule IDs to suppress, e.g. ["tessera/heading-order"]
  },
};
```

### Field behaviour

| Field                           | Behaviour                                                                                                                                                                                                                                                                                                                                                                             |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                            | Unique course identity; seeds the web localStorage key and the cmi5/xAPI activity id. Scaffolders mint a `urn:uuid:…`. Missing → falls back to a fixed value (collides across courses), and the build warns under web, cmi5 and xAPI. `tessera duplicate` regenerates it.                                                                                                             |
| `language`                      | **Required.** Sets `<html lang>` (WCAG 3.1.1) and tags course text in manifests and LMS/LRS records. A missing or malformed tag fails the build, as does `und`, `mul` or `zxx`. Use language, then optional script and region: `en`, `fr-CA`, `zh-Hant-TW`, `es-419`. Look one up at https://r12a.github.io/app-subtags/                                                              |
| `resume`                        | `"auto"` (default) restores saved progress, but **discards it when pages were added, removed, reordered or had their file renamed** since the save, or when a `tessera-learn` update changed the save format. `"never"` always starts fresh. Discarded scores and progress are not remapped, so upload a restructured course to the LMS as a _new version_, not an overwrite in place |
| `navigation.mode: "free"`       | All pages accessible except those blocked by gating quizzes                                                                                                                                                                                                                                                                                                                           |
| `navigation.mode: "sequential"` | Pages unlock one at a time as each completes: a plain page on view, a quiz page on submit, a `graded: true` page once every graded question on it is answered                                                                                                                                                                                                                         |
| `completion.mode: "percentage"` | Completes when `completedPages / totalPages * 100 >= percentageThreshold`. A quiz page counts only once its quiz has been submitted (pass or fail), and a `graded: true` page only once every graded question on it is answered.                                                                                                                                                      |
| `completion.mode: "quiz"`       | Completes when the graded average >= `scoring.passingScore`. Needs a required graded page                                                                                                                                                                                                                                                                                             |
| `completion.mode: "manual"`     | Completes when an author trigger fires. See [Manual completion](docs/scoring.md#manual-completion)                                                                                                                                                                                                                                                                                    |
| `success.from`                  | What judges pass/fail, independent of completion. See [Success criterion](docs/scoring.md#success-criterion)                                                                                                                                                                                                                                                                          |
| `a11y.level: "error"`           | Promotes captions/transcript, empty question labels, heading order and, at build time, Svelte a11y warnings to errors. Missing `alt` and missing media `title` are errors at either level                                                                                                                                                                                             |
| `a11y.ignore`                   | Flat list matched literally against every diagnostic rule ID across all tiers (`tessera/…`, `a11y_…`, bare axe IDs). Suppresses a matching diagnostic at any severity, the missing `alt` / `title` errors included                                                                                                                                                                    |

### Minimum config

Every field but `title` and `language` has a default, so `export default { title: "My Course", language: "en" }` is complete: free nav, full-percentage completion, web export, `passingScore: 70`. Keep the scaffolded `id` and `passingScore`: the build warns without `id` under web, cmi5 or xAPI, and without `passingScore` once a graded page decides pass/fail.

### Runtime hooks: `course.runtime.js`

`course.config.js` is data only: a function value in it fails the build. Functions go in an optional `course.runtime.js` at the course root, as named exports:

| Export      | Type                                     | Purpose                                                                                                                                 |
| ----------- | ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `canAccess` | `(ctx: AccessContext) => boolean`        | Custom page access. Replaces the `navigation.mode` preset. See [Custom access rules](#custom-access-rules).                             |
| `xapi`      | `{ [destinationId]: { auth?, actor? } }` | Resolvers for explicit xAPI destinations, keyed by their `id`. See [Configure the destination](docs/xapi.md#configure-the-destination). |

Both exports are optional. `course.config.js` and `course.runtime.js` both ship in the client bundle, so every value in them is public: never put a secret in either.

### Custom access rules

For anything beyond the two presets (prereqs, instructor approval, time gating), export `canAccess` from `course.runtime.js`. It runs synchronously on every navigation evaluation, so keep it cheap. Here, gate `lesson-5` on a prior quiz score:

```js
// course.runtime.js
import { resolveAccess } from 'tessera-learn';

export function canAccess(ctx) {
  if (!resolveAccess(ctx.config)(ctx)) return false;
  if (ctx.page.slug !== 'lesson-5') return true;
  const i = ctx.manifest.pages.findIndex((p) => p.slug === 'lesson-2-quiz');
  return (ctx.progress.quizScore(i) ?? 0) >= ctx.config.scoring.passingScore;
}
```

`AccessContext` (`ctx`) exposes `pageIndex`, `page`, `manifest`, `progress`, `config`. `canAccess` replaces the preset, so compose with it: `resolveAccess(config)` returns the preset for `navigation.mode`, and `freeAccess` / `sequentialAccess` are re-exported.

Build output, supported browsers, the web export CSP and per-LMS behaviour are in [`node_modules/tessera-learn/docs/export.md`](docs/export.md).

### Validation

The plugin validates on every dev start and build. Errors abort the build and print `[tessera error] ...`; warnings print `[tessera warning] ...` and don't block. `tessera dev` re-validates on save; those errors print and the server keeps running. `pnpm validate <course>` runs the same checks without building and exits non-zero on an error.

---

## Accessibility

Two passes plus components that are accessible by construction.

**Static checks** run inside `validate` / `dev` / `export`, with no setup. `a11y_*` comes from the Svelte compiler, so `validate`, which compiles nothing, never reports it: `dev` prints it as pages compile, and `export`, `a11y` and `check` gate it. Each diagnostic starts with its rule ID, which is what `a11y.ignore` and `a11y.level` match:

| Rule ID                    | Checks                                               |
| -------------------------- | ---------------------------------------------------- |
| `tessera/image-alt`        | `<Image>` has `alt` or `decorative`, not both        |
| `tessera/media-title`      | `<Video>` / `<Audio>` has a `title`                  |
| `tessera/media-captions`   | native `<Video>` has `tracks` or a `transcript`      |
| `tessera/media-transcript` | `<Audio>` and embedded `<Video>` have a `transcript` |
| `tessera/question-label`   | question prompts are not empty                       |
| `tessera/heading-order`    | page headings skip no level                          |
| `a11y_*`                   | the Svelte compiler's accessibility warnings         |

**Runtime audit** (`tessera a11y`, or via `pnpm check`) is the opt-in deep pass: builds the course, renders **every** page headless (incl. quiz-gated), runs [axe-core](https://github.com/dequelabs/axe-core), writes `a11y-report.json` (git-ignored), exits non-zero at/above the impact threshold (default `serious`; `--threshold minor` is stricter). It catches what static can't (computed ARIA, focus order, rendered contrast), checks each `<iframe>` and what it embeds, except a page from another origin (a YouTube or Vimeo `Video`), and uses the web adapter, so it works regardless of `export.standard`. It needs `playwright` and `@axe-core/playwright` as dev dependencies; `@playwright/test` stands in for `playwright`. First run auto-installs Chromium.

Ruleset and severity come from the `a11y` block: see [Field behaviour](#field-behaviour).
