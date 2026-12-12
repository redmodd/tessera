---
'tessera-learn': patch
---

Generate the LMS adapter import in packaged builds without a table of class names. Exports behave the same. The dev server falls back to `localStorage` when no LMS is found, even when `NODE_ENV` is `production`.
