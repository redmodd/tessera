---
'tessera-learn': patch
---

Importing `tessera-learn` in a TypeScript project that doesn't load `vite/client` no longer reports `Property 'env' does not exist on type 'ImportMeta'`.

The main entry now loads `vite/client`. If your project has its own declarations for `import.meta.env` or for asset imports such as `*.svg`, remove any that conflict. If it also loads `vite/client` with `skipLibCheck` off, use the same Vite version as `tessera-learn`.
