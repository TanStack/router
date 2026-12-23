---
'@tanstack/eslint-plugin-router': patch
'@tanstack/eslint-plugin-start': patch
---

Fix the CommonJS types: `require()` returns the plugin itself, so the declarations now use `export =` instead of a default export. The top-level `types` field now points to them too, matching `main`.
