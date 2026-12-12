---
'@tanstack/router-core': patch
'@tanstack/react-router': patch
'@tanstack/solid-router': patch
'@tanstack/vue-router': patch
---

Separate published match presentation stores from live `isFetching` updates in TanStack Router. Staying routes running `beforeLoad` or background loaders no longer trigger extra React commits, Vue re-renders, premature `CatchBoundary` resets across React/Solid/Vue, or redundant `HeadContent`/`Scripts` recomputations. Synchronous `beforeLoad` hooks also skip transient `isFetching: 'beforeLoad'` churn, while `useMatch`, `useMatches`, `useRouterState`, and `router.state.matches` continue to observe async fetching phases.
