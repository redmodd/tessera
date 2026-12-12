---
'tessera-learn': patch
---

`RevealModal` text follows `--tessera-text`, so it stays readable on a dark theme. Buttons and dialogs share one style. The page behind the exit dialog stays still while it is open, as with `RevealModal`. In an already scaffolded `layout.svelte`, change Previous from `nav-btn` to `tessera-btn-secondary` to match Next.
