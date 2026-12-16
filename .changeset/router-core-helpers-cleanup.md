---
'@tanstack/router-core': patch
---

Reduce TanStack Router core bundle size by deduplicating `parseLocation`, `buildLocation` field resolution, `matchRoutes` search sharing, `createNull()` reuse, `qss.decode`, and `isModuleNotFoundError`.
