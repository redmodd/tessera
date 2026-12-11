---
'tessera-learn': patch
---

A course's `canAccess` now receives plain manifest, page and config objects, not reactive proxies, so identity checks on the manifest and `structuredClone` of any of them work.
