---
'@tanstack/react-router': minor
'@tanstack/router-core': minor
---

Add the typed `structuralSharing` option and `ValidateSelected` support to `useRouteContext` (including `Route.useRouteContext`, `RootRoute.useRouteContext`, `RouteApi.useRouteContext`, and `LazyRoute.useRouteContext`) in `@tanstack/react-router`, matching `useMatch`, `useSearch`, `useParams`, `useLoaderData`, and `useLoaderDeps`.

Also re-export the `ResolveUseRouteContext` helper type from `@tanstack/router-core`.

Note for apps with `defaultStructuralSharing: true`: TypeScript now validates `useRouteContext` `select` return types with `ValidateSelected`, matching the other React hooks. Call sites whose `select` returns a function or an object with methods (such as `QueryClient` or an auth client) must pass `structuralSharing: false` to opt out (previously `structuralSharing` was not accepted on `useRouteContext`).
