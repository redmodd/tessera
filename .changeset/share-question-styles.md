---
'tessera-learn': minor
---

Matched pairs in `Matching` stay in line across the two columns. In `Sorting`, the remove button is larger, the "Correct arrangement:" title is a lighter color, and results show the same icons as `MultipleChoice`. Adds the `--tessera-spacing-xs` token (`0.25rem`).

**Breaking:** the built-in questions now share some class names, so custom CSS aimed at the old ones stops applying. To upgrade, rename them:

- `.tessera-mc-question`, `.tessera-fitb-question`, `.tessera-matching-question`, `.tessera-sorting-question` → `.tessera-question-text`
- `.tessera-fitb-correct-answer`, `.tessera-matching-correct-pairs`, `.tessera-sorting-correct-list` → `.tessera-question-answers`
- `.tessera-matching-correct-pairs-title`, `.tessera-sorting-correct-title` → `.tessera-question-answers-title`
- `.tessera-matching-correct-pair`, `.tessera-sorting-correct-item` → `.tessera-question-answers p:not(.tessera-question-answers-title)`
- `.tessera-matching-unmatch`, `.tessera-sorting-remove` → `.tessera-question-remove`

To style one question type, put its class first: `.tessera-mc`, `.tessera-fitb`, `.tessera-matching` or `.tessera-sorting`.
