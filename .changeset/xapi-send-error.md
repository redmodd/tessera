---
'tessera-learn': patch
---

When `sendStatement` is refused because the queue is full or the session has ended, the destination's `error.name` is now `XAPISendError` instead of `XAPIConfigError`. The send that gets a second 401 in a row now reports `XAPIConfigError`, like the sends after it. When an `auth` or `actor` resolver throws, the original error is kept as `error.cause`.
