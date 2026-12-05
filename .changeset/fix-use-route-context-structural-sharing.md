---
'@tanstack/react-router': patch
---

Disable structural sharing in `useRouteContext` (including `Route.useRouteContext`, `RootRoute.useRouteContext`, `RouteApi.useRouteContext`, and `LazyRoute.useRouteContext`) so enabling `defaultStructuralSharing: true` on the router no longer runs `replaceEqualDeep` on route context values or `select` results.

Because `@tanstack/router-core` creates a new `match.context` object on each navigation, components that call `useRouteContext()` without `select` while `defaultStructuralSharing: true` is enabled will now receive the new context reference on each navigation (matching `defaultStructuralSharing: false`). Pass a `select` function (for example `select: (context) => context.queryClient`) to subscribe to stable context properties without re-rendering.
