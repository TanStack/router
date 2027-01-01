---
'@tanstack/router-core': minor
'@tanstack/react-router': minor
'@tanstack/solid-router': minor
'@tanstack/vue-router': minor
---

Add an experimental hook, `useOutlet()`. It returns the page that `<Outlet />` would render, and this page can stay rendered after the router has left it. So an app can keep pages mounted, for example until their exit animation ends. Such a page keeps its last params, search, loader data and location. Its links still lead to the same places, and its blockers no longer block navigations.
