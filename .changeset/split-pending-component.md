---
'@tanstack/router-core': patch
---

Show a code-split `pendingComponent` only once its chunk has loaded, so it no longer suspends into the boundary above it.
