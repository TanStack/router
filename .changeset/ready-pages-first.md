---
'@tanstack/router-core': patch
'@tanstack/react-router': patch
'@tanstack/solid-router': patch
'@tanstack/vue-router': patch
---

A page that is ready at once no longer shows its pending component, also with `pendingMs: 0`. A page whose `loader` or `beforeLoad` only reads from a cache, for example with `queryClient.ensureQueryData()`, used to show the pending component for `pendingMinMs`, half a second by default. The first page of an app still shows it at once, because nothing else is on screen.
