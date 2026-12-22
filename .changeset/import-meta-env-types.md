---
'tessera-learn': patch
---

Importing `tessera-learn` in a TypeScript project that doesn't load `vite/client` no longer reports `Property 'env' does not exist on type 'ImportMeta'`.

If your project declares `import.meta.env` with a type of its own, such as `Record<string, string>`, remove that declaration. If it loads `vite/client` with `skipLibCheck` off, use the same Vite version as `tessera-learn`.
