---
'@tanstack/router-core': patch
'@tanstack/vue-router': patch
---

Make `router.matchRoute`, `useMatchRoute` and `<MatchRoute>` follow the router's `caseSensitive` option when the deprecated `caseSensitive` option of the call is not set.
