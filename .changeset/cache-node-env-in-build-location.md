---
'@tanstack/router-core': patch
---

Cache the per-router `process.env.NODE_ENV` check on `RouterCore` so `buildLocation` avoids repeated `process.env.NODE_ENV` getter reads during production SSR while preserving full client bundle dead-code elimination.
