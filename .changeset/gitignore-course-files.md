---
'create-tessera': patch
---

The scaffolded `.gitignore` only ignores what Tessera builds, so a zip or a `dist` folder among your own course files is no longer left out of git.

An existing workspace keeps its `.gitignore`. To update it, replace the lines `dist`, `a11y-report.json` and `*.zip` with:

```
/courses/*/dist
/courses/*/a11y-report.json
/courses/*/*.zip
```

Thanks @karabarez!
