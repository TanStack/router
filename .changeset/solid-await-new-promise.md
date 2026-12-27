---
'@tanstack/solid-router': patch
---

Update `Await` when its promise changes, for example after `router.invalidate()`. Before, it kept showing the old result.
