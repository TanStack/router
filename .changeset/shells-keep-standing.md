---
'@tanstack/router-core': major
'@tanstack/react-router': major
'@tanstack/solid-router': major
'@tanstack/vue-router': major
---

Show errors that no route handles inside of the root's shell

- When a component throws, the built-in error view replaces the component of the root route. Before, it also replaced the `shellComponent`, which can render `<html>` with its stylesheets and scripts.
- A `notFound()` that a component throws and no route handles shows the built-in "Not Found" text, like one of a loader. Before, it was the error view.
- The `onCatch` of the root route, or else `defaultOnCatch`, also receives such an error. If the callback calls `router.invalidate()` and the component fails again, it runs again, as it already does with an `errorComponent`.
- In Solid, `onCatch` and `defaultOnCatch` only run in the browser, as in React and Vue. The server used to call them, too, when a component threw, and the browser called them again while it hydrated the page.
- An error boundary of the application around the children of the `shellComponent` no longer gets these errors. Put it around the `<Outlet />` of the root component, or set `disableGlobalCatchBoundary: true`.
- The error boundary around all matches is gone. An error that the `shellComponent` or the last error view of the root throws now reaches React, Solid or Vue. A shell also renders after the `beforeLoad` or `loader` of the root has failed, so treat the route context and loader data that it reads as optional.
