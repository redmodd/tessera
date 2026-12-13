---
'tessera-learn': minor
---

Matching a pair in `Matching` no longer pushes the two columns out of line, the remove button in `Sorting` is larger, and its "Correct arrangement:" title uses `--tessera-text-light`. The new `--tessera-spacing-xs` token is `0.25rem`.

**Breaking:** the built-in questions now share some class names, so custom CSS aimed at the old ones stops applying. To upgrade, rename them:

- `.tessera-mc-question`, `.tessera-fitb-question`, `.tessera-matching-question`, `.tessera-sorting-question` → `.tessera-question-text`
- `.tessera-fitb-correct-answer`, `.tessera-matching-correct-pairs`, `.tessera-sorting-correct-list` → `.tessera-question-answers`
- `.tessera-matching-correct-pairs-title`, `.tessera-sorting-correct-title` → `.tessera-question-answers-title`
- `.tessera-matching-correct-pair`, `.tessera-sorting-correct-item` → `.tessera-question-answers p`
- `.tessera-matching-unmatch`, `.tessera-sorting-remove` → `.tessera-question-remove`

To style one question type, put its class first: `.tessera-mc`, `.tessera-fitb`, `.tessera-matching` or `.tessera-sorting`.

Two selectors also reach different elements:

- `.tessera-sorting .correct` and `.tessera-sorting .incorrect` now match the ✓ or ✗ as well as the item. For the item alone, use `.tessera-sorting-placed-item.correct`.
- A `cursor` or `line-height` set on `.tessera-matching-item` no longer reaches its ×. Set it on `.tessera-question-remove`.
