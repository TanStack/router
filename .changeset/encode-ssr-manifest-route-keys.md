---
'@tanstack/router-core': patch
---

Encode route IDs in dehydrated SSR manifest keys (`/` -> `#`) so crawlers do not extract internal route IDs like `/{-$locale}` or `/(root)` from inline hydration scripts, and decode them back during client hydration.
