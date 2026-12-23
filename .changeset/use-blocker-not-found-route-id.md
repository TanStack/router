---
'@tanstack/router-core': patch
'@tanstack/react-router': patch
'@tanstack/solid-router': patch
'@tanstack/vue-router': patch
---

Centralize the `'__notFound__'` blocker route sentinel as `notFoundRouteId` (and `NotFoundRouteId`) in `@tanstack/router-core`, deduplicate `useBlocker`/`Block` idle resolver, legacy option resolution, and location construction across TanStack Router React, Solid, and Vue bindings, preserve enabled blocker lifetime and committed order across callback/option updates (without publishing uncommitted options from suspended renders), and fix legacy `<Block>` condition defaults in Solid and Vue.
