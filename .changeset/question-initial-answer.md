---
'tessera-learn': minor
---

`useQuestion()` takes an `initial` answer, for a widget that starts with a value, such as a slider. Reset and retry go back to it. Widgets can now keep their answer in `q.answer` alone, with no copy of their own.

`q.reset()` in a quiz now clears the quiz's answer as well as the widget. `q.setAnswer()` does nothing while the question is locked. Calling `q.reset()`, `q.setAnswer()` or `retry()` in an `$effect` no longer changes the answer on submit. A widget that copies its value into the quiz with `$effect(() => q.setAnswer(value))` should use `initial` instead, or a retry can leave it unanswered. A quiz retry unlocks its questions before it runs their `reset` options.
