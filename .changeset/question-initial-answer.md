---
'tessera-learn': minor
---

`useQuestion()` takes an `initial` answer, for a widget that starts with a value, such as a slider. Reset and retry go back to it. In a quiz, `q.reset()` now clears the answer too, and `q.setAnswer()` does nothing while the question is locked.

**Breaking:** some custom question widgets need a change. To upgrade:

- Pass `q.setAnswer()` a new array or object. Changing `q.answer` in place no longer updates a standalone widget.
- Replace `$effect(() => q.setAnswer(value))` with `initial`, and read `q.answer`. In a `draw` or `shuffle` quiz, a retry can now leave that widget unanswered.
