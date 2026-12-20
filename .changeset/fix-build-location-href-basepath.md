---
'@tanstack/router-core': patch
---

Keep `ParsedLocation.href` in-app (without `basepath` or output rewrite) by reading it before `executeRewriteOutput` mutates the URL in `buildLocation`.
