---
'tessera-learn': minor
---

A question's score and reported answer stay as they were once it is locked, even if a custom widget changes its own value afterwards.

**Behavior change:** with `feedbackMode: 'immediate'`, a custom widget's `response()`, including `correct`, must be up to date when feedback shows. A `correct` filled in later is ignored, and the question is left out of the score.

Custom widgets that call `q.setAnswer()` on mount no longer log that the learner answered, or that a `draw` quiz has too few questions while the rest are still registering.
