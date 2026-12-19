---
'tessera-learn': patch
---

The first time `tessera dev` starts a course, and the first time after an install, it finds the third-party packages the course uses, so the page no longer reloads by itself when one first loads. Each course keeps its own Vite cache in its `node_modules/.vite`, so starting one course's dev server can't remove the packages another is using. Opening a page that uses a package Vite can't parse no longer stops the dev server. A page saved as UTF-8 with a byte order mark no longer fails validation with a `pageConfig` error.
