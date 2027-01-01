---
'@tanstack/router-core': major
'@tanstack/react-router': major
'@tanstack/solid-router': major
'@tanstack/vue-router': major
'@tanstack/router-plugin': patch
---

Remove the deprecated route and router classes, and create large route trees with less work and less memory

| Version 1                                  | Version 2                               |
| ------------------------------------------ | --------------------------------------- |
| `new Route(options)`                       | `createRoute(options)`                  |
| `new RootRoute(options)`                   | `createRootRoute(options)`              |
| `rootRouteWithContext<Context>()`          | `createRootRouteWithContext<Context>()` |
| `new RouteApi({ id })`                     | `getRouteApi(id)`                       |
| `new FileRoute(path).createRoute(options)` | `createFileRoute(path)(options)`        |
| `FileRouteLoader(path)(loader)`            | the `loader` option of the route        |
| `new Router(options)`                      | `createRouter(options)`                 |

`Route`, `RootRoute`, `RouteApi`, `LazyRoute` and `Router` are still exported as types.

The hooks of a route and its other functions are methods now:

- Call them on their route or route API. `Route.useSearch()` works, `const { useSearch } = Route` and `<Panel useSearch={Route.useSearch} />` do not. To pass a hook on, wrap it: `useSearch={() => Route.useSearch()}`.
- TypeScript reports most calls of a hook or of `redirect` without its route, and in development all of them throw. In production, such a hook can read the nearest route instead. `init`, `update`, `updateLoader`, `lazy` and `addChildren` need their route, too.
- `Object.keys(route)` and `{ ...route }` no longer list them, and neither do they list `Link`.

`route.isRoot` is set when the route joins a tree, like `id` and `fullPath`.

With `moduleResolution: "bundler"`, TypeScript names `@tanstack/router-core` in the declarations that it emits for `createRoute()`, `createRootRoute()` and `getRouteApi()`. It already did that for `createFileRoute()` and `createRouter()`. A package that publishes such declarations needs `@tanstack/router-core` as a dependency. Otherwise its users can get `any` for these types, for example with pnpm.
