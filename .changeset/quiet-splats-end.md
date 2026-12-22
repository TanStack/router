---
'@tanstack/router-core': patch
---

Fix double trailing slash in URLs built for braced splat routes such as `/docs/{$}` and `/files/{$}.json` when `trailingSlash` is `'always'` or `'preserve'`.
