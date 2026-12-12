---
'@tanstack/router-core': patch
'@tanstack/react-router': patch
'@tanstack/solid-router': patch
'@tanstack/vue-router': patch
---

Eliminate unnecessary route-tree commits, selector wakeups, and allocations during client navigation in TanStack Router:

- **Published vs. live match stores (`@tanstack/router-core`):** `router.stores.matches`, `router.stores.byRoute`, and `getMatchStore(routeId)` now hold strictly published matches (excluding out-of-band `isFetching` updates), while `router.stores.liveMatches` and `getMatchStore(routeId, true)` expose transient `isFetching` updates for `useMatch`, `useMatches`, `useRouterState`, and `router.state.matches`. Synchronous `beforeLoad` hooks skip transient `isFetching: 'beforeLoad'` store churn.
- **Dev-only `match.context` freeze (`@tanstack/router-core`):** Freeze `match.context` in development (`process.env.NODE_ENV !== 'production'`) to catch unsupported in-place mutations in loaders, `onStay`, or components with zero production cost.
- **Search & scroll restoration (`@tanstack/router-core`):** Skip redundant search object spreads in `matchRoutes` when a route has no `validateSearch`, fix `setupScrollRestoration` tracked-target sharing across repeated calls, and export `arraysEqual`.
- **Route boundaries & staying matches (`@tanstack/react-router`, `@tanstack/solid-router`, `@tanstack/vue-router`):** Replace `<CatchNotFound>` inside `<Match>` with `<CatchBoundary>`, reset standalone `<CatchNotFound>` on published `router.stores.matches` changes only while faulted (eliminating two extra commits per navigation and avoiding initial-mount `pending → idle` resets), and consolidate React `<Match>` / `<MatchInner>` onto a single fine-grained selector that tracks match identity only while `<MatchInner>` is not committed (faulted or suspended).
- **Data hooks & `<MatchRoute>` (`@tanstack/react-router`, `@tanstack/solid-router`, `@tanstack/vue-router`):** Route `useLoaderData`, `useParams`, `useSearch`, `useLoaderDeps`, and `useRouteContext` through published `byRoute` stores, memoize React `useStructuralSharing`, and avoid unnecessary `<MatchRoute>` commits when match results are unchanged.
- **`<Link>`, `<HeadContent>`, `<Scripts>`, `<Asset>`, `useBlocker`, and `<RouterProvider>` (`@tanstack/react-router`):** Stabilize `state`/`mask` and gate intent handlers in `<Link>`, preserve unchanged `<Script>` `attrs` identity across sibling head/body updates with `replaceEqualDeep` (preventing script re-execution), avoid client hooks on SSR and JSON-LD in `<Asset>`, fall back `Asset` `nonce` to `attrs.nonce`, stop `useBlocker` from re-registering on inline callback re-renders (reading `parsedLocation.search`), and avoid calling `router.update()` when only `<RouterProvider context>` changes.
