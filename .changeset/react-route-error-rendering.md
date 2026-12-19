---
'@tanstack/router-core': patch
'@tanstack/react-router': patch
---

Hydrate configured React route error components in place, including when an ancestor handles a failed loader. Forward render-time `notFound()` errors to the matching not-found boundary without changing their target.
