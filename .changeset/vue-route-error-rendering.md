---
'@tanstack/vue-router': patch
---

Render Vue loader errors in the same configured route boundary on the server and during hydration. Let `CatchBoundary` and `CatchNotFound` catch errors thrown directly in their default slots, and let the root route finish rendering even when its pending component is still loading.

Use `router.invalidate()` instead of `reset()` to retry a failed load. `reset()` only retries rendering after a boundary catches a render exception.
