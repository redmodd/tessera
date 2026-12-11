---
'tessera-learn': patch
---

Remove `totalPages` from the course manifest. A `canAccess` that reads `ctx.manifest.totalPages` should use `ctx.manifest.pages.length`.
