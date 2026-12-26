---
'tessera-learn': patch
---

`tessera duplicate` now copies files and folders named `dist`, `.vite`, `a11y-report.json` or `.tessera*` when they are inside a subfolder of the course, such as a prebuilt widget in `assets/widget/dist/`. Only the build output directly in the course folder is left out.

Thanks @karabarez for their first contribution!
