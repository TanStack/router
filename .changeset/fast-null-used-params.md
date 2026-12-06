---
'@tanstack/router-core': patch
---

Optimize dynamic route `usedParams` allocation in `RouterCore` by using fast-property null-prototype objects (`createFastNull`) for routes with interpolation while keeping `createNull()` for static routes.
