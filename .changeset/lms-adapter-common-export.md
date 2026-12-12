---
'tessera-learn': patch
---

The dev server falls back to `localStorage` when no LMS is found, even when `NODE_ENV` is `production`. Its warning now says what is missing, such as which launch parameters a cmi5 or xAPI course needs. A cmi5 launch now fails with a clear error when the fetch URL returns an empty token or malformed JSON, instead of sending the response text as the credential.
