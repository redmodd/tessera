# tessera-learn

LMS tracking runtime for interactive learning content. One adapter layer (SCORM 1.2, SCORM 2004 4th Edition, cmi5, xAPI 1.0.3, static web), your choice of components.

[Tessera](https://tesseralearn.dev) is a JavaScript framework for building interactive eLearning courses, designed for AI-assisted authoring. Pages are `.svelte` files, the runtime locks the LMS data contract (tracking, completion, scoring, navigation, saved state), and an AI assistant working in the workspace follows the conventions in `AGENTS.md` to write pages and components.

This package is the runtime. You typically don't depend on it directly, because `create-tessera` scaffolds a workspace that pins it for you.

**Tessera is pre-1.0:** it's ready to use for real courses, but backward compatibility isn't guaranteed until 1.0. Read the [changelog](https://github.com/redmodd/tessera/blob/main/packages/tessera-learn/CHANGELOG.md) before you update.

## Install

Use the scaffolder:

```bash
pnpm create tessera@latest my-courses
```

That creates a [workspace](https://tesseralearn.dev/docs/workspace/) with Tessera wired up, a seed course, and a root `AGENTS.md` that points to the authoring guide. Add more courses with `pnpm tessera new <name>`.

## Updating

Ask your assistant to update the framework. It follows [`docs/updating.md`](https://github.com/redmodd/tessera/blob/main/packages/tessera-learn/docs/updating.md), which ships with this package: it checks the [changelog](https://github.com/redmodd/tessera/blob/main/packages/tessera-learn/CHANGELOG.md) and warns you about anything that resets learners' saved progress, and asks whether to go on, before it edits a course. To update by hand, read the changelog first, then run `pnpm add tessera-learn@latest` from the workspace root.

## What's included

- **Hooks** (`tessera-learn`): `useQuestion`, `useQuiz`, `useNavigation`, `useProgress`, `useCompletion`, `usePersistence`, `useCourse`, `useXAPI`.
- **Vite plugin** (`tessera-learn/plugin`): `tesseraPlugin()` wires page/layout discovery, the LMS adapter, and the export pipeline. The `tessera` CLI (`new`/`duplicate`/`dev`/`export`/`validate`/`a11y`/`check`) runs Vite with this plugin and the `$shared` alias for you, so scaffolded workspaces need no `vite.config.js`.
- **Built-in components** (`tessera-learn`): `Callout`, `Image`, `Audio`, `Video`, `Accordion` / `AccordionItem`, `Carousel` / `CarouselSlide`, `RevealModal`, `Quiz`, `MultipleChoice`, `FillInTheBlank`, `Matching`, `Sorting`, `QuestionReview`, `DefaultLayout`.
- **LMS adapters**: SCORM 1.2, SCORM 2004 4th Edition, cmi5, xAPI 1.0.3 ("Tin Can"), static web. Selected via `course.config.js` `export.standard`, or overridden per build with `tessera export --standard <value>`.
- **Accessibility checks**: static rules (alt text, media titles/captions, heading order, `<html lang>`) run inside validation and the build with zero extra dependencies. An opt-in runtime audit (`tessera a11y`, with `playwright` + `@axe-core/playwright` as optional peers) renders every page and gates on axe-core violations; its first run installs the Chromium browser if it's missing.

## Documentation

Guides and examples: [tesseralearn.dev](https://tesseralearn.dev).

The authoring guide ships with this package: `node_modules/tessera-learn/AGENTS.md` holds what every task needs and routes the rest to the reference files in `node_modules/tessera-learn/docs/`. Scaffolded workspaces get a small root `AGENTS.md` that points to it. It is also on [GitHub](https://github.com/redmodd/tessera/blob/main/packages/tessera-learn/AGENTS.md).

## License

MIT
