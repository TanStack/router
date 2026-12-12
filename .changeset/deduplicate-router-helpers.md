---
'@tanstack/router-core': patch
'@tanstack/react-router': patch
'@tanstack/solid-router': patch
'@tanstack/vue-router': patch
---

Reduce client bundle size across TanStack Router core and framework adapters by deduplicating `RootRoute`, `RouteApi.notFound`, location/query parsing, head tag collection, blocker, and Vue `Link`/`useMatch`/`MatchRoute` helpers, and gating dev-only warnings behind `NODE_ENV !== 'production'`.
