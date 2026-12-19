---
'@tanstack/router-core': minor
'@tanstack/react-router': minor
'@tanstack/solid-router': minor
'@tanstack/vue-router': minor
---

Render load errors and not-found views in the nearest handling layout's outlet on the client and server. The layout keeps its data. Use `isNotFoundMatch` to identify a 404, `onError` to report load errors, and `router.invalidate()` to retry. Move document markup shared by layouts and fallbacks to `shellComponent`.

Lazy component import errors surface during rendering. Use `beforeLoad` or `loader` for redirects, not component `preload` callbacks. Failures in `route.lazy()` still count as route load errors.
