---
'tessera-learn': patch
---

A quiz's `submit()` that is refused inside an `$effect`, such as when a timer runs out, no longer submits the quiz later when the learner answers the last question. In the same way, `revealFeedback()` no longer locks a question again after a retry, and `q.commit()` no longer reports each later answer.
