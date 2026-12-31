---
'@tanstack/router-core': patch
'@tanstack/react-router': patch
'@tanstack/solid-router': patch
'@tanstack/vue-router': patch
---

A `pendingComponent` or `defaultPendingComponent` that is loaded on demand, through code splitting or `lazyRouteComponent`, is only shown once its code has arrived. Until then the previous page stays. In React the pending component of a layout used to replace the layout, in Vue the page became empty, and in Solid the next page waited for the code of its pending component.

The code of a `defaultPendingComponent` starts to load when a page has to wait, no longer when `pendingMs` is over.
