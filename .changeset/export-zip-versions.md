---
'tessera-learn': patch
---

An export only removes zips it could have written, so `intro-source-assets.zip` survives the export of a course titled "Intro". A `version` that cannot go in the zip name, such as `12/25/2026` or `v2`, is now a validation error. It must start with a digit and may have letters, digits, `.`, `-`, `+` and `_`.
