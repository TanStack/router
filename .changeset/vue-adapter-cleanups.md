---
'@tanstack/vue-router': patch
---

Reduce client bundle size in `@tanstack/vue-router` by reusing `isModuleNotFoundError` from `@tanstack/router-core`, using compile-time `isServer` checks in `lazyRouteComponent`, simplifying `useMatch` store lookup, and using shorthand prop constructors in `MatchRoute`.
