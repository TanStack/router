---
'@tanstack/router-core': major
'@tanstack/react-router': major
'@tanstack/solid-router': major
'@tanstack/vue-router': major
'@tanstack/router-devtools-core': patch
---

Render load errors and not-found views in the nearest handling layout's outlet on the client and server. The layout keeps its data and its `status` stays `'success'`: the failure is its `error`, so `isNotFound(match.error)` identifies a 404. A route's own failure still replaces the route and sets its `status` to `'error'` or `'notFound'`, and so does a `notFound({ routeId })` that targets a layout below the root. Use `router.invalidate()` to retry. Move document markup shared by layouts and fallbacks to `shellComponent`.

When a layout displays the failure of a route below it, the `head`, `scripts` and `headers` of the failed route do not apply. Set response headers that the error page needs, such as `Cache-Control` or a content security policy, on the layout. The hidden route can have the `status` `'pending'` in `router.state.matches`, although nothing loads. The devtools show the state "Active" for the routes of such a page.

`onCatch` and `defaultOnCatch` still run for load errors, once for each error that a route displays, and now in Vue, too. No error boundary catches a load error any more, so there is no `componentStack`, and React neither prints the error nor calls `onCaughtError`. If you report errors with `createRoot(container, { onCaughtError })`, set `defaultOnCatch` as well.

Lazy component import errors surface during rendering. An error in a component's own `preload()` no longer fails the load, and the component renders. Use `beforeLoad` or `loader` for redirects, not component `preload` callbacks. Failures in `route.lazy()` still count as route load errors.

Load failures follow simpler rules:

- When several routes fail in one load, the failure closest to the root is shown.
- After a load failure, a layout stays on screen while the code of its `errorComponent` or `notFoundComponent` loads.
- A visible pending component stays for `pendingMinMs`, also when the `notFoundComponent` or `errorComponent` of a parent replaces it.
- `notFound({ routeId })` accepts the throwing route or one of its matched parents. Any other ID is ignored.
- When `beforeLoad` fails, loaders of routes hidden by the fallback do not run. Stale data of the routes above it refreshes in the background. The next navigation refreshes stale data that the fallback has hidden.
- A `beforeLoad` that returns synchronously no longer waits a microtask before the next guard runs. To leave the route, throw `redirect()` instead of queueing a navigation from the hook.
- For a load failure, `errorComponent: false` and `notFoundComponent: false` count as not set: the next parent with a handler displays it, otherwise the router default does.
- Without an `errorComponent` on the route, its parents or the router, the built-in error view replaces the failed route only. Its layouts stay mounted.
- Exceeding the redirect limit is a load error of the redirecting route.
- A `Promise` thrown by `beforeLoad` or a loader is the route's error as thrown.
- `parentMatchPromise` no longer exposes a failed parent's error. It resolves with the parent match once the parent's loader settled.
- On the server, a value thrown by a functional `ssr` option is a load error of its route.
- `hydrate()` rejects when the `route.lazy()` file of a server-rendered route cannot be imported.

A `notFound()` thrown while rendering a route that has an `errorComponent` but no `notFoundComponent` is displayed by the nearest parent `notFoundComponent`, like one thrown by a route without an `errorComponent`. It used to end in the router's top-level error view.

Only routes with children display unknown URLs. When only `/posts/$postId` exists, `/posts/1/edit` renders the nearest parent `notFoundComponent`. If the post page had a `notFoundComponent` of its own, it used to render as if the URL existed.

An unknown URL below a layout whose `notFoundComponent` is in a `route.lazy()` file hydrates without a mismatch.

An `<Outlet />` inside the view that a layout displays for such a failure renders nothing. For an unknown URL, a `notFoundComponent` with an `<Outlet />` used to render itself without end.

The built-in error view is a `<details>` element without inline styles. Opening and closing it no longer submits a form around it, and screen readers announce whether it is open.

A page that navigates from an effect right after it appears, for example to remove `?saved=true`, keeps the background refresh of its data. The stale data used to stay on screen.

With `scrollRestoration`, a server-rendered error or 404 in the root's outlet restores the scroll position like the page it replaces.

In Vue, the route's boundary no longer catches an error thrown while a route renders on the server. The error reaches the application's error handling and fails the render: the render call rejects, or the body of a response that already started streaming errors. The boundary used to call `onCatch` and the response left out the failed subtree. A page with `scrollRestoration` and a root `shellComponent` now hydrates without a mismatch.

In Vue, `onCatch` runs once for an error of a route that also has a `notFoundComponent`. It used to run twice.

`router.loadRouteChunk` no longer accepts its undocumented second argument, and Vue's `lazyRouteComponent` no longer accepts its undocumented third argument.
