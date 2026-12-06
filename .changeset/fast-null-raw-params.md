---
'@tanstack/router-core': patch
---

Optimize cached route match `rawParams` allocation in `new-process-route-tree` by using fast-property null-prototype objects (`createFastNull`), accelerating repeated `Object.assign` copies on route-match cache hits.
