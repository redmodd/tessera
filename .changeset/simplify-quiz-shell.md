---
'tessera-learn': minor
---

In an immediate-feedback `Quiz`, keyboard focus stays on the Submit button after the last question, unless the question's feedback takes it.

On phones, quiz progress reads "Question 2 of 3" instead of "2/3".

**Breaking:** these quiz classes are gone. Style the replacement instead:

- `.tessera-quiz-progress-desktop`, `.tessera-quiz-progress-mobile` → `.tessera-quiz-progress-text`
- `.tessera-quiz-btn-submit` → `.tessera-quiz-nav .tessera-btn-primary`
