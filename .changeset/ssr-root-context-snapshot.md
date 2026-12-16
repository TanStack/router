---
'@tanstack/router-core': patch
---

Avoid copying the router context twice during SSR when the root route has no `context` hook.
