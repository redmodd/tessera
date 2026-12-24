---
'tessera-learn': patch
---

The error shown when an LMS export is opened outside an LMS suggests `pnpm dev <course>`, which works from the workspace root. The hints the `tessera` CLI prints when no course is named, and after `new` and `duplicate`, suggest commands that work there too. A mistyped course name lists the available courses without explaining how to name one.
