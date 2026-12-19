---
'tessera-learn': patch
---

`tessera dev` finds the third-party packages a course uses when it starts, so the page no longer reloads by itself the first time one loads. Each course keeps its own Vite cache in its `node_modules/.vite`, so starting one course's dev server can't remove the packages another is using.
