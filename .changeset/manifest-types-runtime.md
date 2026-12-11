---
'tessera-learn': minor
---

**Breaking:** the `ctx.manifest` a custom `canAccess` receives no longer has `totalPages`. To upgrade, use `ctx.manifest.pages.length`.
