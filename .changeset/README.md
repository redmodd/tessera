# Changesets

This directory contains [changesets](https://github.com/changesets/changesets): files describing the changes that land in the next release. Each one becomes an entry in the package's `CHANGELOG.md`, which is what end users read.

## Adding a changeset

```bash
pnpm changeset
```

Commit the generated `.md` file alongside your code change. [CONTRIBUTING.md](../CONTRIBUTING.md#releases) says when a PR needs a changeset, how to write one, and which entries need a label such as `**Breaking:**`.
