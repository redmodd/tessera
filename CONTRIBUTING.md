# Contributing to Tessera

Thanks for your interest in contributing. This document covers how to get the repo running locally, the conventions the project follows, and how releases work.

## Prerequisites

- Node.js >= 24.15 (CI tests Node 24 and 26 on Linux, Windows and macOS)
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

[AGENTS.md](./AGENTS.md) has the repo layout and the conventions to follow. [TESTING.md](./TESTING.md) covers the test layout, single-file runs, the variant pre-build and debugging.

## Editing the authoring guide

The course authoring guide lives at `packages/tessera-learn/AGENTS.md`, with on-demand reference files in `packages/tessera-learn/docs/`. Edit them there: both ship in `tessera-learn`'s `files` field, so they install into every scaffolded project under `node_modules/tessera-learn/`. There is no copy of it elsewhere: `create-tessera` scaffolds only a small pointer stub from `packages/create-tessera/templates/workspace/AGENTS.md`, which `@`-imports the guide and lands at the workspace root. The repo-root `AGENTS.md` is a separate document: the monorepo dev guide for working on Tessera itself.

## Branch + commit style

- Branch off `main`. Use a short prefix for the branch name (`feat/`, `fix/`, `chore/`, `docs/`).
- Commit messages follow Conventional Commits-ish prefixes (`feat:`, `fix:`, `chore:`, `docs:`, `test:`, `refactor:`). The repo's existing history is the best reference.
- Keep PRs focused. If you find unrelated cleanup along the way, prefer a separate PR.

## Tests

- If you change adapter behavior (SCORM 1.2, SCORM 2004, cmi5, xAPI 1.0.3, web) or navigation/progress logic, run the e2e suite (`pnpm test:e2e`) locally before opening a PR.
- New features should ship with tests. Bug fixes should ship with a regression test that fails before your change and passes after.

## Adapter changes

Tessera supports five delivery modes: SCORM 1.2, SCORM 2004 4th Edition, cmi5, xAPI 1.0.3, and static web. If your change touches the runtime API surface or any adapter:

- Check that the change works (or is appropriately gated) in every mode.
- Note in the PR description which modes were tested and how.

## Releases

Releases are managed by [changesets](https://github.com/changesets/changesets). CI gates every PR on `pnpm changeset status --since=origin/<base branch>`, so any PR that changes a file under a published package (`packages/tessera-learn/` or `packages/create-tessera/`, including tests and in-package docs) needs a changeset:

```bash
pnpm changeset
```

Pick the affected packages, choose `patch` / `minor` / `major`, and write a few short sentences aimed at end users: lead with what they will notice, not how the code changed. Commit the generated file in `.changeset/`. For a change with no user-facing impact (an internal refactor, a test-only change), still add a `patch` and start it with `**Internal:**`: an _empty_ changeset (`changeset add --empty`) does **not** satisfy the gate once package files have changed. Say what was refactored or tested; the heading already says nothing changes for users.

The label an entry starts with decides which section of the release notes it lands in:

| Start the entry with        | When                                                                                                                                                                            | Release notes section |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| `**Breaking:**`             | A working course, script or custom component fails until it is edited, such as a removed export, a rejected CLI flag or a raised peer version. Follow it with the upgrade step. | Breaking changes      |
| `**Saved progress reset:**` | Learners part-way through a course start over once it is re-exported on the new version. Say which courses are affected.                                                        | Saved progress resets |
| `**Behavior change:**`      | Nothing fails, but a correctly configured course acts differently, most often in what the LMS records. Say what to adjust to keep the old result.                               | Behavior changes      |
| No label, `minor`           | An addition.                                                                                                                                                                    | New and improved      |
| No label, `patch`           | A fix.                                                                                                                                                                          | Fixes                 |
| `**Dependencies:**`         | It only bumps dependencies. Follow it with a list of the bumps. The Dependabot workflow adds this itself.                                                                       | Dependencies          |
| `**Internal:**`             | No user-facing impact, such as a refactor or a test-only change.                                                                                                                | Internal              |

Add one changeset per kind of change: a PR that adds an option and breaks another gets two files, and both link to the same commit in the release notes. Only the start of an entry can hold a label, and `pnpm test:scripts` fails on one anywhere else. Keep upgrade steps in the same file as the change they belong to. The release notes drop the label, since the section heading says the same. `**Breaking:**` and `**Behavior change:**` ship as a `minor` while the packages are below 1.0. The authoring guide (`packages/tessera-learn/docs/updating.md`) has the assistant warn the author about `**Saved progress reset:**` entries before it changes a course.

`create-tessera` and `tessera-learn` are version-locked (changesets `fixed`): a changeset for either one releases **both** at the same new version, so they always share a version number. This is what lets `create-tessera` pin `tessera-learn` to its own version.

Only PRs confined to root-level files (root docs, CI config, the top-level `tests/` suite) can skip the changeset.

Once changesets land on `main`, the Release workflow opens (or updates) a `chore: release` PR that bumps the versions and updates each `CHANGELOG.md`. `scripts/group-changelog.mjs` then groups the new entries into the sections above. The GitHub releases copy the result. Merging the PR publishes both packages to npm.

## Reporting bugs / requesting features

Use the issue templates on GitHub. For bugs, please include the export mode (SCORM 1.2 / SCORM 2004 / cmi5 / xAPI 1.0.3 / web) and the LMS (if applicable). Adapter behavior is highly sensitive to LMS quirks.

## Code of conduct

Be kind and constructive. See our [Code of Conduct](./CODE_OF_CONDUCT.md).
