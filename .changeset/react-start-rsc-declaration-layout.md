---
'@tanstack/react-start-rsc': patch
---

Declaration files are now emitted to `dist/esm`, next to the JavaScript, instead of `dist/esm/src`. Imports through the package's `exports` resolve as before. Only deep imports of `dist/esm/src/*` are affected.
