---
'tessera-learn': minor
---

`useQuestion()` takes an `initial` answer, for a widget that starts with a value, such as a slider. Reset and retry go back to it. In a quiz, `q.reset()` now clears the answer too, and `q.setAnswer()` does nothing while the question is locked.
