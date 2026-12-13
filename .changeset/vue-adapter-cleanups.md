---
'@tanstack/vue-router': patch
---

Clean up `@tanstack/vue-router` adapters and avoid redundant `useMatchRoute` / `MatchRoute` reactive work: reuse `isModuleNotFoundError` from `@tanstack/router-core` and compile-time `isServer` checks in `lazyRouteComponent`, simplify `useMatch` store lookup, derive minimal effective location keys with structural equality stabilization and non-reactive SSR in `useMatchRoute`, and forward `params`/`search` and preserve optional `includeSearch`/`pending` defaults in `MatchRoute`.
