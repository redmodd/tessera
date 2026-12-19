# Contributing to Tessera

Thanks for your interest in contributing. This document covers how to get the repo running locally, the conventions the project follows, and how releases work.

## Prerequisites

- Node.js >= 24.15 (CI tests Node 24 and 26)
- [pnpm](https://pnpm.io/) (the repo is a pnpm workspace; `package.json` pins the version in `packageManager`)

## Getting set up

```bash
git clone https://github.com/redmodd/tessera.git
cd tessera
./scripts/setup-e2e.sh   # pnpm install + build + Playwright browsers
pnpm test
pnpm test:e2e
```

If you only need unit tests, `pnpm install && pnpm build && pnpm test` is enough. The setup script is a convenience for getting the full e2e suite running.

See [TESTING.md](./TESTING.md) for the test layout, single-file runs, the variant pre-build, and debugging tips.

## Repo layout

```
packages/
  tessera-learn/     # Framework runtime + Vite plugin + CLI (owns the course authoring guide)
  create-tessera/    # Scaffolder
tests/
  e2e/               # Playwright specs
  fixtures/          # Course projects used by e2e (committed)
AGENTS.md            # Monorepo dev guide (working on Tessera itself)
```

## Editing the authoring guide

The course authoring guide lives at `packages/tessera-learn/AGENTS.md`, with on-demand reference files in `packages/tessera-learn/docs/`. Edit them there: both ship in `tessera-learn`'s `files` field, so they install into every scaffolded project under `node_modules/tessera-learn/`. There is no copy of it elsewhere: `create-tessera` scaffolds only a small pointer stub from `packages/create-tessera/templates/workspace/AGENTS.md`, which `@`-imports the guide and lands at the workspace root. The repo-root `AGENTS.md` is a separate document: the monorepo dev guide for working on Tessera itself.

## Branch + commit style

- Branch off `main`. Use a short prefix for the branch name (`feat/`, `fix/`, `chore/`, `docs/`).
- Commit messages follow Conventional Commits-ish prefixes (`feat:`, `fix:`, `chore:`, `docs:`, `test:`, `refactor:`). The repo's existing history is the best reference.
- Keep PRs focused. If you find unrelated cleanup along the way, prefer a separate PR.

## Tests

- Unit tests: `pnpm test` (Vitest, runs in both packages). Add `:coverage` for v8 reports.
- E2E: `pnpm test:e2e`. If you change adapter behavior (SCORM 1.2, SCORM 2004, cmi5, xAPI 1.0.3, web) or navigation/progress logic, run the e2e suite locally before opening a PR.
- New features should ship with tests. Bug fixes should ship with a regression test that fails before your change and passes after.

See [TESTING.md](./TESTING.md) for full details: single-test runs, the variant pre-build that produces `tests/.e2e-variants/`, debugging failed CI runs, etc.

## Adapter changes

Tessera supports five delivery modes: SCORM 1.2, SCORM 2004 4th Edition, cmi5, xAPI 1.0.3, and static web. If your change touches the runtime API surface or any adapter:

- Check that the change works (or is appropriately gated) in every mode.
- Note in the PR description which modes were tested and how.

## Releases

Releases are managed by [changesets](https://github.com/changesets/changesets). CI gates every PR on `pnpm changeset status --since=origin/main`, so any PR that changes a file under a published package (`packages/tessera-learn/` or `packages/create-tessera/`, including tests and in-package docs) needs a changeset:

```bash
pnpm changeset
```

Pick the affected packages, choose `patch` / `minor` / `major`, and write a brief summary aimed at end users. Commit the generated file in `.changeset/`. For a change with no user-facing impact (an internal refactor, a test-only change), still add a `patch`: an _empty_ changeset (`changeset add --empty`) does **not** satisfy the gate once package files have changed.

Start the entry with a label when the reader may need to act:

- `**Breaking:**` when a working course, script or custom component fails until it is edited, such as a removed export, a rejected CLI flag or a raised peer version. Follow it with the upgrade step.
- `**Behavior change:**` when nothing fails but a correctly configured course acts differently, most often in what the LMS records. Say what to adjust to keep the old result.
- `**Saved progress reset:**` when learners part-way through a course start over once it is re-exported on the new version. Say which courses are affected. The authoring guide (`packages/tessera-learn/docs/updating.md`) has the assistant warn the author about these entries before it changes a course.

Fixes and additions take no label. In an entry with several paragraphs, label each paragraph that needs one. `**Breaking:**` and `**Behavior change:**` ship as a `minor` while the packages are below 1.0.

`create-tessera` and `tessera-learn` are versioned separately: a changeset releases only the packages it names. `create-tessera` has pnpm add the latest `tessera-learn` when it runs, so a framework release doesn't need a `create-tessera` one.

`create-tessera` does bundle some of `tessera-learn` at build time. A change to any of these needs a changeset that names both packages:

- `packages/tessera-learn/templates/course/`
- `cli-args.ts`, `project-name.ts` and `template-copy.ts` in `packages/tessera-learn/src/plugin/`
- the `svelte` range in `peerDependencies`

A change under `packages/create-tessera/` needs a changeset that names `create-tessera`. CI checks both rules.

Only PRs confined to root-level files (root docs, CI config, the top-level `tests/` suite) can skip the changeset.

A `chore: release` PR is opened automatically once changesets land on `main`. Merging it publishes each package with a new version to npm.

## Reporting bugs / requesting features

Use the issue templates on GitHub. For bugs, please include the export mode (SCORM 1.2 / SCORM 2004 / cmi5 / xAPI 1.0.3 / web) and the LMS (if applicable). Adapter behavior is highly sensitive to LMS quirks.

## Code of conduct

Be kind and constructive. We follow the [Contributor Covenant](https://www.contributor-covenant.org/version/2/1/code_of_conduct/) v2.1.
