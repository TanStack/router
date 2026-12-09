---
'@tanstack/router-core': minor
'@tanstack/react-router': minor
'@tanstack/solid-router': minor
'@tanstack/vue-router': minor
---

Unify `notFoundComponent` and `errorComponent` bubbling across client navigation, SSR, hydration, and render-time throws in TanStack Router, and export `isNotFoundMatch(match)` from `@tanstack/router-core`, `@tanstack/react-router`, `@tanstack/solid-router`, and `@tanstack/vue-router`:

- Keep catching parent and root routes mounted (`status: 'success'`, `_notFound: true`) and render their `notFoundComponent` in `<Outlet />` when `notFound()` bubbles to an ancestor, targets `rootRouteId`, or handles a fuzzy URL miss, while replacing non-root routes that throw `notFound()` themselves or are explicitly targeted via `notFound({ routeId })` (`status: 'notFound'`).
- Align render-time `throw notFound()` bubbling across React, Solid, and Vue `<CatchNotFound>` / `<CatchBoundary>` boundaries.
- Align SSR and client `errorComponent` bubbling (including lazy ancestor `errorComponent` chunk preloading and server boundary lookup).
- Add and export `isNotFoundMatch(match)` to identify active not-found boundary matches across both `status: 'notFound'` and `_notFound: true` outcomes.
