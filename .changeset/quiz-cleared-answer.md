---
'tessera-learn': patch
---

In a quiz, a custom question that clears its answer with `setAnswer(undefined)` now counts as unanswered, so Submit stays disabled until the learner answers it again. An `incorrect-only` retry asks a cleared question again instead of locking it as correct. Clearing a question that is locked during an attempt, by its feedback or as already correct, does nothing. `revealFeedback()` does nothing for a question without a complete answer.
