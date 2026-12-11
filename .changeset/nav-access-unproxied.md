---
'tessera-learn': patch
---

A course's `canAccess` now receives the manifest and page objects themselves, not reactive proxies, so identity checks and `structuredClone(ctx.page)` work.
