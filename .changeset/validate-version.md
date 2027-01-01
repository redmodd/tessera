---
'tessera-learn': minor
---

**Breaking:** `version` in `course.config.js` must be a string that starts with a digit and has only ASCII letters, digits, `.`, `-`, `+` and `_`, for every export standard. Any other fails validation. To upgrade, change it to fit, such as `v2` to `2.0.0` or `12/25/2026` to `2026-12-25`. The zip name uses at most its first 100 characters.
