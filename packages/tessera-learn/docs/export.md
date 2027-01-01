# Export and LMS behaviour

Part of the Tessera authoring guide. [`AGENTS.md`](../AGENTS.md) holds the rules that apply to every task: read it first.

## Build output

`pnpm export <course>` writes into the course folder:

| `export.standard` | What ships                                  | Where                     |
| ----------------- | ------------------------------------------- | ------------------------- |
| `web`             | Static site (HTML/CSS/JS + `assets/`)       | `dist/` (any static host) |
| `scorm12`         | SCORM 1.2 package                           | a zip in `exports/`       |
| `scorm2004`       | SCORM 2004 4th Edition package              | a zip in `exports/`       |
| `cmi5`            | cmi5 package (AU + manifest)                | a zip in `exports/`       |
| `xapi`            | xAPI 1.0.3 "Tin Can" package (`tincan.xml`) | a zip in `exports/`       |

The zip is named `<title>-<version>-<standard>-<timestamp>.zip`, such as `my-course-1.0.0-scorm12-20261227T153012Z.zip`: the slugified `title` and the `version` from `course.config.js`, the export standard, and the UTC time of the export. A long title or version is cut to 100 characters.

Under every standard, `version` must be a string that starts with a digit and has only ASCII letters, digits, `.`, `-`, `+` and `_`, such as `1.2.0` or `2026-12-25`. Validation reports any other as an error. A missing or empty `version` counts as `1.0.0`.

An export never deletes earlier zips, so they stay in `exports/` until you delete them. `tessera duplicate` leaves `exports/` out.

Upload the zip via your LMS's import flow; drop `dist/` (web) on any static host.

To package one course for several LMSs, export once per `--standard`. An unknown `--standard` value fails before the build runs.

## Supported browsers

Exported courses run in:

| Browser             | Minimum version |
| ------------------- | --------------- |
| Chrome / Edge       | 111             |
| Firefox             | 133             |
| Safari / iOS Safari | 16.4            |

- The build rewrites newer JS and CSS syntax for these browsers but adds no polyfills: in course code, use only browser APIs and CSS features these versions support (check MDN's compatibility table). CSS is rewritten only while it's minified, so leave `build.minify` and `build.cssMinify` on.
- To change the target for one course, set `build.target` in its `tessera.config.js` (see [Customising the build](../AGENTS.md#customising-the-build-optional)). CSS follows it.

## Web export Content-Security-Policy

Web builds emit a baseline CSP `<meta>` (LMS packages and the dev server don't). It allows any `https:` for images/media/frames/network, but **not** for scripts, styles, or fonts, so a CDN script/stylesheet/font is blocked until you allow its origin. Extend per-directive via `export.csp` (sources are **appended** to the baseline, never replaced):

```js
export: {
  standard: 'web',
  csp: {
    'style-src': ['https://fonts.googleapis.com'],
    'font-src': ['https://fonts.gstatic.com'],
  },
}
```

- `export.csp: false` drops the meta entirely (use when your host sets a CSP header).
- To **tighten** or replace a directive, use a `transformIndexHtml` hook: `export.csp` only adds.
- Ignored unless `standard` is `'web'`.

## LMS behaviour

The runtime translates author intent into adapter calls automatically. The author-relevant differences:

| Concern                     | SCORM 1.2                                                                                                                                                      | SCORM 2004 4th                                                                                                                                  | cmi5 / xapi                          |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| Completion + success        | One field (`lesson_status`) with no "unknown"; `passed` waits for completion, `failed` for completion or a final score                                         | Two independent fields (`completion_status`, `success_status`)                                                                                  | Completed + Passed/Failed statements |
| Score scale to LMS          | `score.raw` (0–100)                                                                                                                                            | `score.raw` (0–100) **and** `score.scaled` (0–1)                                                                                                | `result.score.scaled` (0–1)          |
| Saved state cap             | ~4 KB (plan for 4096 bytes)                                                                                                                                    | 64000 bytes                                                                                                                                     | LRS-defined (typically unbounded)    |
| Answer length in LMS record | First 255 characters (a list keeps whole items, but a performance step too long on its own keeps the start of its answer); a longer correct answer is left out | First 250 characters of each fill-in `[,]` part and performance step answer, or 4000 (long-fill-in, other); a longer correct answer is left out | Full                                 |
| Resume after reload         | From `cmi.suspend_data`                                                                                                                                        | From `cmi.suspend_data`                                                                                                                         | From `tessera-state` (State API)     |

Author-facing consequences:

- **A failing learner who cannot complete stays `incomplete` on SCORM 1.2 until the score is final**, then reports `failed`. The score is final once every graded page, optional ones included, has scored 100 or run out of tries: a quiz its `maxAttempts`, each graded `useQuestion` its `maxRetries`. Without those limits it never is, and neither is it while a failed `gatesProgress` quiz locks a graded page. Under `completion.mode: "quiz"` a final failure can never complete, so SCORM 1.2 and 2004 exit normally, ending the attempt: the LMS can start the next launch as a new attempt, with progress and quiz attempts reset. cmi5 sends a final `failed` right away rather than at session end.
- **Keep persisted state small under SCORM 1.2**: it shares the ~4 KB `suspend_data` budget with progress, bookmarks and saved answers. For a long or question-heavy course, export `scorm2004`, `cmi5` or `xapi` instead; validation warns when the page count alone nears the limit.
- **Under SCORM, a saved character outside ASCII costs 6 bytes** (an emoji 12). Count typed answers and `usePersistence` text in other scripts at that rate.
- **`tessera validate` warns when a `<FillInTheBlank>` answer is left out of the LMS record**: under SCORM, one over the length cap or past the 10th; under SCORM 2004, cmi5 and xAPI, one they would read as a delimiter or reject, such as one starting with `{lang=`, `{case_matters=` or `{order_matters=` (or with a `[,]` part that does). Grading still uses every answer.
- **Saved question answers give way first.** When a save would exceed the `suspend_data` limit, a quiz draw not yet submitted is left out first, then answers, until it fits, and the console warns once about each. Scores, attempts, retries and locks still restore. The questions come back without the answer shown, or, in a quiz with `draw` or `shuffle`, not at all until Retry draws a new set. A quiz left before Submit draws a new set too.
- **`scoring.passingScore` is the mastery score.** An LMS-supplied mastery score overrides it at launch under SCORM 1.2, SCORM 2004 and cmi5.
- **A package declares a pass mark** (`adlcp:masteryscore`, `minNormalizedMeasure`, cmi5 `masteryScore`) **only under `completion.mode: "quiz"` with a quiz verdict.** Anywhere else a `scoring.passingScore` you set still gates quiz pages that set `gatesProgress`, still decides the verdict, and scores are still reported, but the LMS gets no threshold of its own to judge them against.
- A failed `adapter.init()` renders a visible "This course couldn't start" panel, never a silent degradation.

### Local testing

| Standard  | How to test                                                                                |
| --------- | ------------------------------------------------------------------------------------------ |
| scorm12   | Upload the exported zip to [SCORM Cloud](https://cloud.scorm.com) (free) or Reload Player  |
| scorm2004 | SCORM Cloud (easiest); also Moodle, Cornerstone, SuccessFactors, Canvas                    |
| cmi5      | Upload the exported zip to SCORM Cloud and use its generated cmi5 dispatch URL             |
| xapi      | Upload the exported zip to SCORM Cloud (imports `tincan.xml`) and launch the generated URL |
| web       | Serve `dist/` from any static host                                                         |

Inspect the LMS API call log to confirm `lesson_status` / `completion_status` / interactions look right.
