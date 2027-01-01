---
'@tanstack/router-core': major
'@tanstack/react-router': major
'@tanstack/solid-router': major
'@tanstack/vue-router': major
---

Remove the deprecated `NotFoundRoute` class and the `notFoundRoute` router option

Set `notFoundComponent` on the root route or on a layout instead, or `defaultNotFoundComponent` on the router. It is a component, not a route: it has no loader of its own and renders no `<Outlet />`. See [Migrating from `NotFoundRoute`](https://tanstack.com/router/latest/docs/framework/react/guide/not-found-errors#migrating-from-notfoundroute).
