---
'@tanstack/router-core': patch
---

Resolve a relative `to` of `getRouteApi(id).redirect()` from the path of the route. It used the route ID, so below a pathless layout `getRouteApi('/_auth/old').redirect({ to: '../new' })` went to `/_auth/new` instead of `/new`. A relative `mask` had the same problem.
