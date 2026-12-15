---
'@tanstack/router-core': patch
---

Avoid allocating a hydration script queue for server requests that redirect or end before hydration.
