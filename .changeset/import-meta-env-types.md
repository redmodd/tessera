---
'tessera-learn': patch
---

Importing `tessera-learn` in a TypeScript project that doesn't load `vite/client` no longer reports `Property 'env' does not exist on type 'ImportMeta'`.

If your project declares its own type for `import.meta.env`, replace it with `vite/client`, or add your variables to the global `ImportMetaEnv` interface.
