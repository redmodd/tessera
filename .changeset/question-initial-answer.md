---
'tessera-learn': minor
---

**Breaking:** some custom question widgets need a change. To upgrade:

- Pass `q.setAnswer()` a new array or object. Changing `q.answer` in place no longer updates a standalone widget.
- Replace `$effect(() => q.setAnswer(value))` with `initial`, and read `q.answer`. In a `draw` or `shuffle` quiz, a retry can now leave that widget unanswered.
- Record the answer with `q.setAnswer()` or `initial` in a standalone widget with its own Submit button. Without it, `q.submit()` and `q.commit()` now do nothing.
