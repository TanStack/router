---
'@tanstack/vue-router': patch
---

Update `Await` when its promise changes, for example after `router.invalidate()` or when only the path params change. Before, it kept showing the result of its first promise. If the new load cancelled a request that was still on its way, the page showed its error view and kept it. Now the old result stays until the new one is there.
