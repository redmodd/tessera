---
'tessera-learn': patch
---

A custom quiz question that clears its answer with `setAnswer(undefined)` now counts as unanswered, and clearing a locked question does nothing. `revealFeedback()` does nothing until the question's answer is complete.
