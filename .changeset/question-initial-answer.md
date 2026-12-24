---
'tessera-learn': minor
---

`useQuestion()` takes an `initial` answer, for a widget that starts with a value, such as a slider. Reset and retry go back to it. In a quiz, `q.reset()` now clears the answer too, and `q.setAnswer()` does nothing while the question is locked.

**Behavior change:** a standalone `q.submit()` and every `q.commit()` do nothing until the answer is complete, so a blank or half-built answer is no longer scored or reported to the LMS. To accept partial answers, leave out `complete` or have it return `true` for them. `null`, which an emptied number input gives, now always counts as unanswered; before, it could reach the LMS as the text `null`, marked correct.

A quiz's `submit()` that is refused inside an `$effect`, such as when a timer runs out, no longer submits the quiz later when the learner answers the last question. In the same way, `revealFeedback()` no longer locks a question again after a retry, and `q.commit()` no longer reports each later answer.

**Breaking:** some custom question widgets need a change. To upgrade:

- Pass `q.setAnswer()` a new array or object. Changing `q.answer` in place no longer updates a standalone widget.
- Replace `$effect(() => q.setAnswer(value))` with `initial`, and read `q.answer`. In a `draw` or `shuffle` quiz, a retry can now leave that widget unanswered.
- Record the answer with `q.setAnswer()` or `initial` in a standalone widget with its own Submit button. Without it, `q.submit()` and `q.commit()` now do nothing.
