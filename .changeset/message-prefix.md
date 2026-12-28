---
'tessera-learn': patch
---

Console warnings and errors that started with `Tessera:`, `Tessera cmi5:`, `Tessera xAPI:` or `Tessera (dev):`, and several with no prefix, now start with `[tessera]`, `[tessera cmi5]` or `[tessera xapi]`. Searching the console for `[tessera` finds them all. If you filter logs on the old text, update the filter.
