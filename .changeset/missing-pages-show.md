---
'@tanstack/react-router': patch
'@tanstack/solid-router': patch
'@tanstack/vue-router': patch
---

Show the `defaultNotFoundComponent` when a component throws `notFound()` and neither its route nor a parent route has a `notFoundComponent`. It replaces the component of the root route. The router used to show its generic error view. With React and Vue this works only in the browser. With `disableGlobalCatchBoundary: true` the error still leaves the router.

When a component throws `notFound({ routeId })` and that route has no `notFoundComponent`, the root route handles the error. This used to end in the generic error view, too.

The same `notFound()` object can be thrown on several pages. It used to remember the route that displayed it first, so the other pages could not show their own `notFoundComponent`.

A `notFound()` that a component throws no longer shows the component of the deprecated `notFoundRoute`. Give the root route a `notFoundComponent` instead.
