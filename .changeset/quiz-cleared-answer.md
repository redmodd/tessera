---
'tessera-learn': patch
---

In a quiz, a custom question that clears its answer with `setAnswer(undefined)` now counts as unanswered, so Submit stays disabled until the learner answers it again. Clearing a locked question does nothing. `revealFeedback()` does nothing for a question without a complete answer. In a quiz with `draw` or `shuffle`, a widget whose `reset` clears its answer no longer keeps late questions out of a retry.
