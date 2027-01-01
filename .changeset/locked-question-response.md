---
'tessera-learn': minor
---

**Behavior change:** with `feedbackMode: 'immediate'`, a custom widget's `response()`, including `correct`, must be up to date when feedback shows. A `correct` filled in later is ignored, and the question is left out of the score.
