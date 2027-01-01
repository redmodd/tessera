---
'tessera-learn': minor
---

**Behavior change:** a standalone `q.submit()` and every `q.commit()` do nothing until the answer is complete, so a blank or half-built answer is no longer scored or reported to the LMS. To accept partial answers, leave out `complete` or have it return `true` for them. `null`, which an emptied number input gives, now always counts as unanswered; before, it could reach the LMS as the text `null`, marked correct.
