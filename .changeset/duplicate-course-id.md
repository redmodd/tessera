---
'tessera-learn': patch
---

- `tessera duplicate` now gives the copy its own `id` wherever the `id` sits in the object `course.config.js` exports, including in a one-line config or under a double-quoted key. Before, the copy could keep the source course's `id` and share its saved progress. If the config exports a variable or a function call, the `id` is left alone and the command warns you to set it.
- `tessera duplicate` no longer changes the source course through a symlink. Symlinks are copied as they are, so links to `shared/` still work. A symlink that would break in the copy, or lead to the wrong file or the source course, stops the command with an error.
- `tessera duplicate` reminds you to change any `xapi` `activityId` in the copy.
- If `tessera new` or `tessera duplicate` fails part way, it prints a short error and removes the new folder, or names the folder if it can't be removed.
- The "Available courses" list includes courses whose folder is a symlink.
