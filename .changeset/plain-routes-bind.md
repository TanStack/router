---
'@tanstack/react-router': major
'@tanstack/solid-router': major
'@tanstack/vue-router': major
---

Leave the deprecated route classes out of apps that do not use them

`createRoute`, `createRootRoute`, `createFileRoute` and `getRouteApi` return routes with the same hooks and `Link` as before, but no longer instances of the deprecated `Route`, `RootRoute` and `RouteApi` classes. The same goes for `createRouter` and the `Router` class in React and Vue.
