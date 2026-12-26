---
'tessera-learn': patch
---

`tessera duplicate` now gives the copy its own `id` wherever the `id` sits in `course.config.js`, including in a one-line config or under a double-quoted key. Before, the copy could keep the source course's `id` and share its saved progress.
