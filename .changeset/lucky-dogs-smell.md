---
'@tanstack/start-server-core': patch
---

Reduce per-request allocations when TanStack Start appends unfiltered response Link headers without an Early Hints callback.
