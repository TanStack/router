---
'@tanstack/router-core': patch
'@tanstack/react-router': patch
'@tanstack/solid-router': patch
'@tanstack/vue-router': patch
---

Reduce client bundle size across TanStack Router core and framework adapters by binding hooks and `Link` directly onto core `BaseRoute`/`BaseRouteApi` objects in `createRoute`, `createRootRoute`, and `getRouteApi` (allowing unused deprecated adapter constructors to tree-shake out), deduplicating `RootRoute` (extending `Route`), removing redundant `RouteApi.notFound` overrides, aliasing `BaseRoute` helpers (`addChildren`, `updateLoader`), removing the redundant root `_path` assignment, and gating the `id && path` error message behind `NODE_ENV !== 'production'`.
