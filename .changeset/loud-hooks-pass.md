---
'@tanstack/router-core': patch
---

An error in a route's `onEnter`, `onStay` or `onLeave` no longer interrupts the navigation. In all adapters, the callbacks of the other routes and the events `onLoad` and `onBeforeRouteMount` were skipped. In Solid and Vue, `router.state.isLoading` also stayed `true` until the next navigation, stale data was not refreshed, and a view transition was skipped.

The error is an uncaught error in all adapters now. In Solid and Vue it was only logged on the first load, and `router.load()` and `router.invalidate()` rejected with it.
