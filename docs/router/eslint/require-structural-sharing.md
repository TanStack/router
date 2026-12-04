---
id: require-structural-sharing
title: Require structuralSharing when a React TanStack Router select function returns a new reference
---

In `@tanstack/react-router`, selector hooks compare the result of `select` by reference (`Object.is`) unless `structuralSharing: true` is enabled (or `defaultStructuralSharing: true` is configured on the router). When a `select` function (inline or a same-file function/helper) returns a freshly allocated object or array on every call (such as an object literal, array literal, `.map()`, `.filter()`, `.reduce(..., {})`, `Object.keys()`, or `new Set()`), React treats the value as changed on every router state update and re-renders the component unnecessarily.

This rule checks the following `@tanstack/react-router` hooks, as well as the route-bound selector hooks (`useMatch`, `useParams`, `useSearch`, `useLoaderData`, `useLoaderDeps`) on `Route` instances and `getRouteApi(...)` created in the same file (imported `Route` instances from other modules are not tracked):

- `useRouterState`
- `useMatches`
- `useChildMatches`
- `useParentMatches`
- `useLocation`
- `useMatch`
- `useParams`
- `useSearch`
- `useLoaderData`
- `useLoaderDeps`

When `select` returns a freshly allocated object or array reference and `structuralSharing` is not specified in the hook options, the rule reports a warning. Passing `structuralSharing: true` preserves references across renders for JSON-compatible values. Passing `structuralSharing: false` explicitly opts out (for example, when intentionally returning non-serializable values like a `Map` or `Set`).

This rule applies only to `@tanstack/react-router`. Solid and Vue adapters do not have `structuralSharing` or the same React `useSyncExternalStore` re-render hazard. It is included in the `flat/react-recommended` and `react-recommended` configs.

See the [Render Optimizations guide](../guide/render-optimizations.md) for more information.

## Rule Details

Examples of **incorrect** code for this rule:

<!-- ::start:tabs variant="files" -->

```tsx title="src/components/RouteSummary.tsx"
/* eslint "@tanstack/router/require-structural-sharing": "warn" */
import { useMatches, useRouterState } from '@tanstack/react-router'

export function RouteSummary() {
  const summary = useRouterState({
    select: (state) => ({
      pathname: state.location.pathname,
      routePattern: state.matches[state.matches.length - 1]?.fullPath ?? '/',
      isLoading: state.isLoading,
    }),
  })

  const matchIds = useMatches({
    select: (matches) => matches.map((match) => match.id),
  })

  return (
    <div>
      {summary.pathname} ({matchIds.length})
    </div>
  )
}
```

<!-- ::end:tabs -->

Examples of **correct** code for this rule:

<!-- ::start:tabs variant="files" -->

```tsx title="src/components/RouteSummary.tsx"
/* eslint "@tanstack/router/require-structural-sharing": "warn" */
import { useMatches, useRouterState } from '@tanstack/react-router'

export function RouteSummary() {
  const summary = useRouterState({
    select: (state) => ({
      pathname: state.location.pathname,
      routePattern: state.matches[state.matches.length - 1]?.fullPath ?? '/',
      isLoading: state.isLoading,
    }),
    structuralSharing: true,
  })

  const matchIds = useMatches({
    select: (matches) => matches.map((match) => match.id),
    structuralSharing: true,
  })

  return (
    <div>
      {summary.pathname} ({matchIds.length})
    </div>
  )
}
```

<!-- ::end:tabs -->

## Attributes

- [x] ✅ React Recommended (`flat/react-recommended`, `react-recommended`)
- [ ] 🔧 Fixable
