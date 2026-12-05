---
'tessera-learn': patch
'create-tessera': patch
---

`tessera a11y` needs `@axe-core/playwright` 4.14.1 or later; older versions hang on a page with a same-origin iframe sandboxed without `allow-scripts`. New projects start on 4.14.1.
