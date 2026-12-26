---
'tessera-learn': patch
---

- `tessera duplicate` now gives the copy its own `id` wherever the `id` sits in the object `course.config.js` exports, including in a one-line config or under a double-quoted key. Before, the copy could keep the source course's `id` and share its saved progress. If the config exports a variable or a function call, the `id` is left alone and the command warns you to set it.
- Duplicating a course that is a symlink, or whose `course.config.js` is one, makes a separate copy and leaves the source course unchanged.
- `tessera duplicate` reminds you to change the copy's `xapi` `activityId` when it has one.
- If `tessera new` or `tessera duplicate` fails part way, it prints a short error and removes the new course folder.
