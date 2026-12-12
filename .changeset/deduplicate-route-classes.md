---
'@tanstack/router-core': patch
'@tanstack/react-router': patch
'@tanstack/solid-router': patch
'@tanstack/vue-router': patch
---

Reduce client bundle size across TanStack Router core and framework adapters by deduplicating `RootRoute` (extending `Route`), removing the redundant `RouteApi.notFound` override, aliasing `BaseRoute` helpers (`addChildren`, `updateLoader`), removing the redundant root `_path` assignment, and gating the `id && path` error message behind `NODE_ENV !== 'production'`.
