---
'tessera-learn': patch
---

`q.reset()` in a quiz now clears the stored answer, and does nothing while the question is locked. Clearing an unanswered question no longer starts the attempt. Calling `q.reset()` or `q.setAnswer()` in an `$effect` no longer changes the answer on submit. A starting answer set on mount no longer keeps a saved `draw` that no longer fits the quiz.
