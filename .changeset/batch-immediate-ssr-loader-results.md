---
'@tanstack/router-core': patch
---

Reduce promise creation during server rendering by batching results for routes without loaders and routes skipped by selective SSR.
