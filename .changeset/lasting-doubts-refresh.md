---
'@tanstack/router-core': patch
---

Do not lose a `router.invalidate()` when another navigation starts before the refresh of the page is done. The data stays invalid until new data replaces it. A navigation that stays on the page, for example to another hash, takes over the running loader. After leaving the page, the loader runs again on the next visit. The old data used to count as fresh again, with `staleTime: Infinity` until the next `router.invalidate()`.
